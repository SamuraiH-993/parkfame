import 'dart:math';
import 'package:intl/intl.dart';
import 'models.dart';

/// Capital letters and digits only, e.g. "uba 123x" -> "UBA123X".
String normPlate(String p) => p.toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');

/// Unique id for one action. Re-sending it is safe: the server keeps only the first copy.
String newClientId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  final r = Random.secure();
  final tail = List.generate(12, (_) => chars[r.nextInt(chars.length)]).join();
  return '${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}$tail';
}

bool isToday(DateTime d) {
  final n = DateTime.now();
  return d.year == n.year && d.month == n.month && d.day == n.day;
}

String money(num v) => 'UGX ${NumberFormat('#,##0').format(v)}';
String fmtSessionDay(DateTime d) => DateFormat('EEE, d MMM').format(d);
String fmtDateTime(DateTime d) => DateFormat('d MMM, HH:mm').format(d);
String fmtTime(DateTime d) => DateFormat('HH:mm').format(d);

String fmtDuration(int minutes) {
  if (minutes < 60) return '$minutes min';
  final d = minutes ~/ 1440;
  final h = (minutes % 1440) ~/ 60;
  final m = minutes % 60;
  if (d > 0) return '${d}d ${h}h';
  return m == 0 ? '${h}h' : '${h}h ${m}m';
}

String sizeLabel(String size) => size == 'motorcycle' ? 'Motorcycle' : 'Car';

int _ceilDiv(int a, int b) => a <= 0 ? 0 : (a + b - 1) ~/ b;

/// Same rules as the server (backend/src/billing.ts), so the phone can show a price without internet.
/// The lot's session ("today"): it starts at 8 PM and ends at 1 PM the next day (East Africa time, UTC+3, the same as the
/// server). Every check-in belongs to the session it was made in, even one made at 1 AM. A check-in between 1 PM and
/// 8 PM belongs to the session that starts at 8 PM that evening.
const int sessionStartHour = 20;
const int sessionEndHour = 13;
const int sessionUtcOffsetHours = 3;

DateTime sessionDayStart(DateTime t) {
  final u = t.toUtc().add(const Duration(hours: sessionUtcOffsetHours));
  final day = u.hour < sessionEndHour ? u.day - 1 : u.day;
  return DateTime.utc(u.year, u.month, day, sessionStartHour).subtract(const Duration(hours: sessionUtcOffsetHours)).toLocal();
}

DateTime sessionDayEnd(DateTime start) => start.add(const Duration(hours: 17));

/// A vehicle's day starts the moment it is checked in and lasts 18 hours (no grace period): after 18 hours a new day
/// starts for that vehicle and is charged again. Day parking = flat 1,000. Monthly cars owe nothing per visit (they are billed per month).
/// For the first 30 days every day is 18 hours. After 30 days the days become 24 hours.
const int dayMinutes = 18 * 60;
const int longStayMinutes = 30 * 1440;

Quote stayQuote(DateTime entry, DateTime end, String size, Rates rates, {String parkingType = 'standard', bool monthly = false, int? billedDays}) {
  final stop = end.isBefore(entry.add(const Duration(minutes: 1))) ? entry.add(const Duration(minutes: 1)) : end;
  final int minutes = _ceilDiv(stop.difference(entry).inSeconds, 60);

  if (parkingType == 'day') return Quote(minutes, 1, 1000, 1000, null);

  if (monthly) {
    final int nights = max<int>(1, _ceilDiv(minutes, 1440));
    return Quote(minutes, nights, 0, 0, null); // monthly vehicles are billed once a month (Account > Monthly vehicles), not per visit
  }

  final rate = rates.rateFor(size);
  // a normal vehicle pays only for the days that were billed (day 1 at check-in, then one more each time staff bill it);
  // nothing is added automatically
  if (billedDays != null) {
    final int d = max<int>(1, billedDays);
    return Quote(minutes, d, rate, d * rate, null);
  }
  final int shortDays = min<int>(max<int>(1, _ceilDiv(minutes, dayMinutes)), longStayMinutes ~/ dayMinutes);
  final int longDays = minutes > longStayMinutes ? _ceilDiv(minutes - longStayMinutes, 1440) : 0;
  final int blocks = shortDays + longDays;
  // the next day (and the next charge) starts just after the current day ends
  final DateTime next = longDays == 0 && shortDays * dayMinutes < longStayMinutes
      ? entry.add(Duration(minutes: shortDays * dayMinutes + 1))
      : entry.add(Duration(minutes: longStayMinutes + longDays * 1440 + 1));
  return Quote(minutes, blocks, rate, blocks * rate, next);
}
