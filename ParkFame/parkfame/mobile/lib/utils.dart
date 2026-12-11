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
/// The first block is always due at check-in (no free grace). Day parking = flat 1,000.
/// Monthly cars pay 2,000 for every started night. After 30 days the blocks become 24 hours.
Quote stayQuote(DateTime entry, DateTime end, String size, Rates rates, {String parkingType = 'standard', bool monthly = false}) {
  final stop = end.isBefore(entry.add(const Duration(minutes: 1))) ? entry.add(const Duration(minutes: 1)) : end;
  final int minutes = _ceilDiv(stop.difference(entry).inSeconds, 60);

  if (parkingType == 'day') return Quote(minutes, 1, 1000, 1000, null);

  if (monthly) {
    final int nights = max<int>(1, _ceilDiv(minutes, 1440));
    return Quote(minutes, nights, 2000, nights * 2000, entry.add(Duration(days: nights)));
  }

  final rate = rates.rateFor(size);
  final int blockMin = (rates.blockHours <= 0 ? 12 : rates.blockHours) * 60;
  final int windowMin = (rates.overstayHours * 60).round();
  final int stdBlocks = 1 + max<int>(0, _ceilDiv(minutes - windowMin, blockMin) - 1);
  final int stdMax = _ceilDiv(30 * 1440, blockMin);
  final int paidUntil = stdMax * blockMin;
  final int longBlocks = minutes > paidUntil + windowMin ? _ceilDiv(minutes - paidUntil - windowMin, 1440) : 0;
  final int blocks = min<int>(stdBlocks, stdMax) + longBlocks;

  DateTime next;
  if (stdBlocks < stdMax) {
    next = entry.add(Duration(minutes: windowMin + stdBlocks * blockMin + 1));
  } else {
    next = entry.add(Duration(minutes: paidUntil + windowMin + longBlocks * 1440 + 1));
  }
  return Quote(minutes, blocks, rate, blocks * rate, next);
}
