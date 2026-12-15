class SizeRate {
  final String label;
  final num ratePerBlock;
  const SizeRate(this.label, this.ratePerBlock);
  factory SizeRate.fromJson(Map<String, dynamic> j) => SizeRate((j['label'] ?? '') as String, (j['ratePerBlock'] ?? 0) as num);
}

class Rates {
  final int blockHours;
  final int graceMinutes;
  final num overstayHours;
  final Map<String, SizeRate> sizes;
  const Rates({this.blockHours = 18, this.graceMinutes = 0, this.overstayHours = 0, this.sizes = const {}});

  factory Rates.fromJson(Map<String, dynamic>? j) {
    if (j == null) return const Rates();
    final sizes = <String, SizeRate>{};
    final raw = j['sizes'];
    if (raw is Map) {
      raw.forEach((k, v) {
        if (v is Map) sizes[k.toString()] = SizeRate.fromJson(Map<String, dynamic>.from(v));
      });
    }
    return Rates(
      blockHours: ((j['blockHours'] ?? 18) as num).toInt(),
      graceMinutes: ((j['graceMinutes'] ?? 0) as num).toInt(),
      overstayHours: (j['overstayHours'] ?? 0) as num,
      sizes: sizes,
    );
  }

  /// UGX per day (18 hours). The fixed tariff is the fallback: motorcycle 1,000 / car 2,000.
  num rateFor(String size) => sizes[size]?.ratePerBlock ?? (size == 'motorcycle' ? 1000 : 2000);
}

class Lot {
  final String id;
  final String name;
  final String address;
  final int capacity;
  final bool active;
  final Rates rates;
  const Lot({required this.id, required this.name, this.address = '', this.capacity = 0, this.active = true, this.rates = const Rates()});

  factory Lot.fromJson(Map<String, dynamic> j) => Lot(
        id: j['id'] as String,
        name: (j['name'] ?? '') as String,
        address: (j['address'] ?? '') as String,
        capacity: ((j['capacity'] ?? 0) as num).toInt(),
        active: j['active'] != false,
        rates: Rates.fromJson(j['rates'] is Map ? Map<String, dynamic>.from(j['rates'] as Map) : null),
      );
}

class Payment {
  final num amount;
  final DateTime at;
  /// The session this money counts in (the session it was received in). Older records have none: the vehicle's own session.
  final DateTime? dayStart;
  /// More than 1 when the vehicle paid several days upfront at check-in (e.g. UGX 3,000 for a motorcycle = 3 days).
  final int? upfrontDays;
  const Payment(this.amount, this.at, {this.dayStart, this.upfrontDays});
}

class Quote {
  final int minutes;
  final int blocks;
  final num ratePerBlock;
  final num amount;
  final DateTime? nextIncreaseAt;
  final num paidAmount;
  final num balance;
  const Quote(this.minutes, this.blocks, this.ratePerBlock, this.amount, this.nextIncreaseAt, {this.paidAmount = 0, this.balance = 0});

  factory Quote.fromJson(Map<String, dynamic> j) {
    final next = j['nextIncreaseAt'];
    return Quote(
      ((j['minutes'] ?? 0) as num).toInt(),
      ((j['blocks'] ?? 0) as num).toInt(),
      (j['ratePerBlock'] ?? 0) as num,
      (j['amount'] ?? 0) as num,
      next == null ? null : DateTime.parse(next as String).toLocal(),
      paidAmount: (j['paidAmount'] ?? 0) as num,
      balance: (j['balance'] ?? 0) as num,
    );
  }
}

class ParkSession {
  final String id;
  final String lotId;
  final String? lotName;
  final String plate;
  final String size; // 'small' (car) or 'motorcycle'
  final String status; // 'parked' or 'exited'
  final DateTime entryAt;
  final DateTime? exitAt;
  final String? ownerName;
  final String? ownerPhone;
  final bool hasPhoto;
  final Rates? rates;
  final bool pending; // still waiting on this phone to be sent
  final String parkingType; // 'standard' or 'day'
  final bool monthly;
  final num paidAmount;
  final List<Payment> payments;
  final DateTime? dayStart;
  final num? amount;
  final int? minutes;
  final String? plateSource;
  final String? checkedInBy;
  final bool unpaid;
  final bool backdated; // recorded by an admin as already parked before the app was in use
  final int? billedDays; // days billed so far; a new day is only added when staff bill it (null = monthly / day parking)

  const ParkSession({
    required this.id,
    required this.lotId,
    this.lotName,
    required this.plate,
    required this.size,
    required this.status,
    required this.entryAt,
    this.exitAt,
    this.ownerName,
    this.ownerPhone,
    this.hasPhoto = false,
    this.rates,
    this.pending = false,
    this.parkingType = 'standard',
    this.monthly = false,
    this.paidAmount = 0,
    this.payments = const [],
    this.dayStart,
    this.amount,
    this.minutes,
    this.plateSource,
    this.checkedInBy,
    this.unpaid = false,
    this.backdated = false,
    this.billedDays,
  });

  static DateTime? _dt(dynamic v) => v == null ? null : DateTime.parse(v as String).toLocal();

  factory ParkSession.fromJson(Map<String, dynamic> j) {
    final pays = <Payment>[];
    final rawPays = j['payments'];
    if (rawPays is List) {
      for (final p in rawPays) {
        if (p is Map && p['at'] != null) {
          pays.add(Payment((p['amount'] ?? 0) as num, DateTime.parse(p['at'] as String).toLocal(),
              dayStart: p['dayStart'] == null ? null : DateTime.parse(p['dayStart'] as String).toLocal(),
              upfrontDays: (p['upfrontDays'] as num?)?.toInt()));
        }
      }
    }
    final by = j['checkedInBy'];
    return ParkSession(
      id: j['id'] as String,
      lotId: (j['lotId'] ?? '') as String,
      lotName: j['lotName'] as String?,
      plate: (j['plate'] ?? '') as String,
      size: (j['size'] ?? 'small') as String,
      status: (j['status'] ?? 'parked') as String,
      entryAt: DateTime.parse(j['entryAt'] as String).toLocal(),
      exitAt: _dt(j['exitAt']),
      ownerName: j['ownerName'] as String?,
      ownerPhone: j['ownerPhone'] as String?,
      hasPhoto: j['hasPhoto'] == true,
      rates: j['rates'] is Map ? Rates.fromJson(Map<String, dynamic>.from(j['rates'] as Map)) : null,
      parkingType: (j['parkingType'] ?? 'standard') as String,
      monthly: j['monthly'] == true,
      paidAmount: (j['paidAmount'] ?? 0) as num,
      payments: pays,
      dayStart: _dt(j['dayStart']),
      amount: j['amount'] as num?,
      minutes: (j['minutes'] as num?)?.toInt(),
      plateSource: j['plateSource'] as String?,
      checkedInBy: by is Map ? by['name'] as String? : null,
      unpaid: j['unpaid'] == true,
      backdated: j['backdated'] == true,
      billedDays: (j['billedDays'] as num?)?.toInt(),
    );
  }

  ParkSession _copy({String? status, DateTime? exitAt, num? amount, int? minutes, num? paidAmount, List<Payment>? payments}) => ParkSession(
        id: id,
        lotId: lotId,
        lotName: lotName,
        plate: plate,
        size: size,
        status: status ?? this.status,
        entryAt: entryAt,
        exitAt: exitAt ?? this.exitAt,
        ownerName: ownerName,
        ownerPhone: ownerPhone,
        hasPhoto: hasPhoto,
        rates: rates,
        pending: pending,
        parkingType: parkingType,
        monthly: monthly,
        paidAmount: paidAmount ?? this.paidAmount,
        payments: payments ?? this.payments,
        dayStart: dayStart,
        amount: amount ?? this.amount,
        minutes: minutes ?? this.minutes,
        plateSource: plateSource,
        checkedInBy: checkedInBy,
        unpaid: unpaid,
        backdated: backdated,
        billedDays: billedDays,
      );

  /// When the days billed so far are over. null = this vehicle is not billed day by day (monthly, day parking).
  DateTime? get billedUntil =>
      (billedDays == null || monthly || parkingType == 'day') ? null : entryAt.add(Duration(minutes: billedDays! * 18 * 60));

  /// True when the billed day has ended and staff may bill the next day (nothing is billed automatically).
  /// How many days were paid upfront at check-in (0 = none; the first day alone is not counted as "upfront").
  int get upfrontDays => payments.fold<int>(0, (m, p) => (p.upfrontDays ?? 0) > m ? p.upfrontDays! : m);
  /// The money received upfront at check-in (the payment that carries the days), 0 if none.
  num get upfrontAmount => payments.where((p) => (p.upfrontDays ?? 0) > 1).fold<num>(0, (t, p) => t + p.amount);

  bool get canBillAgain => status == 'parked' && !pending && billedUntil != null && !DateTime.now().isBefore(billedUntil!);

  /// The same record with one more payment added (used for payments still waiting to be sent).
  ParkSession withPayment(Payment p) => _copy(paidAmount: paidAmount + p.amount, payments: [...payments, p]);

  /// The same record shown as already checked out (used for check-outs still waiting to be sent).
  ParkSession asExited({required DateTime exitAt, required num amount, required int minutes}) =>
      _copy(status: 'exited', exitAt: exitAt, amount: amount, minutes: minutes);
}
