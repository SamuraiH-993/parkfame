import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../models.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets.dart';

/// Asks before billing one more day for a vehicle whose billed day has ended (nothing is billed automatically).
Future<void> confirmBillAgain(BuildContext context, ParkSession s) async {
  final st = context.read<AppState>();
  final rate = (s.rates ?? st.lot?.rates)?.rateFor(s.size) ?? (s.size == 'motorcycle' ? 1000 : 2000);
  final messenger = ScaffoldMessenger.of(context);
  final ok = await showDialog<bool>(
    context: context,
    builder: (d) => AlertDialog(
      title: const Text('Bill another day?'),
      content: Text('The billed day of ${s.plate} has ended. ${money(rate)} will be added to what it owes.'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(d, true), child: Text('Bill ${money(rate)}')),
      ],
    ),
  );
  if (ok != true) return;
  try {
    await st.billAgain(s);
    messenger.showSnackBar(SnackBar(content: Text('${s.plate} billed for another day (${money(rate)}).')));
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(e.toString())));
  }
}

/// One vehicle in a list (Parked, Not paid, History).
/// [showDefaults] = always show how many times this vehicle has defaulted (the Not paid screen); elsewhere the tag only
/// appears from the second time.
class SessionTile extends StatelessWidget {
  final ParkSession s;
  final bool showDefaults;
  /// Show the "Bill another day" switch on the card itself (the Not paid screen) once the billed day has ended.
  final bool showBillAgain;
  const SessionTile({super.key, required this.s, this.showDefaults = false, this.showBillAgain = false});

  @override
  Widget build(BuildContext context) {
    final st = context.watch<AppState>();
    final owing = st.balanceOf(s);
    final fee = st.feeOf(s);
    final times = st.timesNotPaid(s.plate);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Material(
        color: Brand.surface,
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: () => showSessionSheet(context, s),
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), border: Border.all(color: Brand.line)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
             Row(children: [
              PfVehicleBadge(s.size),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(s.plate, maxLines: 1, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, letterSpacing: .5)),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    s.status == 'exited' && s.exitAt != null ? 'In ${fmtDateTime(s.entryAt)}  -  Out ${fmtDateTime(s.exitAt!)}' : 'In ${fmtDateTime(s.entryAt)}',
                    style: const TextStyle(color: Brand.muted, fontSize: 12),
                  ),
                  if (s.monthly || s.parkingType == 'day' || s.pending || s.backdated || s.upfrontDays > 1 || (showDefaults ? times > 0 : times > 1)) ...[
                    const SizedBox(height: 6),
                    Wrap(spacing: 6, runSpacing: 4, children: [
                      if (showDefaults ? times > 0 : times > 1) PfChip('Defaulted $times\u00D7', Brand.danger),
                      if (s.upfrontDays > 1) PfChip('Paid ${s.upfrontDays} days upfront', Brand.ok),
                      if (s.monthly) const PfChip('Monthly', Brand.ok),
                      if (s.parkingType == 'day') const PfChip('Day parking', Brand.accent),
                      if (s.backdated) const PfChip('Back-dated', Brand.warn),
                      if (s.pending) const PfChip('Not sent', Brand.warn),
                    ]),
                  ],
                ]),
              ),
              const SizedBox(width: 8),
              // amounts shrink to fit (up to 150 wide) instead of overflowing when they grow, e.g. UGX 100,000
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 150),
                child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerRight,
                    child: Text(money(fee), maxLines: 1, style: const TextStyle(fontWeight: FontWeight.w800)),
                  ),
                  const SizedBox(height: 2),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerRight,
                    child: owing > 0
                        ? Text('owes ${money(owing)}', maxLines: 1, style: const TextStyle(color: Brand.danger, fontSize: 12, fontWeight: FontWeight.w700))
                        : const Text('paid', maxLines: 1, style: TextStyle(color: Brand.ok, fontSize: 12, fontWeight: FontWeight.w700)),
                  ),
                ]),
              ),
             ]),
             if (showBillAgain && s.canBillAgain) ...[
               const SizedBox(height: 10),
               Container(
                 padding: const EdgeInsets.only(top: 6),
                 decoration: const BoxDecoration(border: Border(top: BorderSide(color: Brand.line))),
                 child: Row(children: [
                   Expanded(
                     child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                       const Text('Bill another day', style: TextStyle(fontWeight: FontWeight.w700)),
                       Text('Billed day ended ${fmtDateTime(s.billedUntil!)}', style: const TextStyle(color: Brand.muted, fontSize: 12)),
                     ]),
                   ),
                   const SizedBox(width: 12),
                   Switch(value: false, onChanged: (v) {
                     if (v) confirmBillAgain(context, s);
                   }),
                 ]),
               ),
             ],
            ]),
          ),
        ),
      ),
    );
  }
}

Future<void> showSessionSheet(BuildContext context, ParkSession session) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Brand.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
    builder: (_) => SessionSheet(initial: session),
  );
}

class SessionSheet extends StatefulWidget {
  final ParkSession initial;
  const SessionSheet({super.key, required this.initial});
  @override
  State<SessionSheet> createState() => _SessionSheetState();
}

class _SessionSheetState extends State<SessionSheet> {
  late Future<Uint8List?> _photo;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _photo = _loadPhoto();
  }

  Future<Uint8List?> _loadPhoto() async {
    final st = context.read<AppState>();
    try {
      String? b64 = widget.initial.pending ? await st.localPhoto(widget.initial) : await st.api.photo(widget.initial.id);
      if (b64 == null || b64.isEmpty) return null;
      final comma = b64.indexOf(',');
      if (b64.startsWith('data:') && comma > 0) b64 = b64.substring(comma + 1);
      return base64Decode(b64);
    } catch (_) {
      return null;
    }
  }

  ParkSession _current(AppState st) {
    for (final x in [...st.parked, ...st.history, ...st.notPaid]) {
      if (x.id == widget.initial.id) return x;
    }
    return widget.initial;
  }

  void _toast(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  Future<num?> _askAmount(num owed) async {
    final c = TextEditingController(text: owed.toStringAsFixed(0));
    final r = await showDialog<num>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Receive payment'),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Owing: ${money(owed)}', style: const TextStyle(color: Brand.muted)),
          const SizedBox(height: 12),
          TextField(controller: c, keyboardType: TextInputType.number, autofocus: true, decoration: const InputDecoration(hintText: 'Amount received')),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d), child: const Text('Cancel')),
          FilledButton(
            onPressed: () {
              final v = num.tryParse(c.text.trim());
              if (v == null || v <= 0) return;
              Navigator.pop(d, v);
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
    c.dispose();
    return r;
  }

  Future<void> _pay(AppState st, ParkSession s) async {
    final amount = await _askAmount(st.balanceOf(s));
    if (amount == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final out = await st.pay(s, amount: amount);
      if (!mounted) return;
      _toast(out.sent ? 'Received ${money(out.amount)}' : 'Saved on this phone: ${money(out.amount)} will be sent when there is a signal');
    } catch (e) {
      if (mounted) _toast(e.toString());
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _checkOut(AppState st, ParkSession s) async {
    final owing = st.balanceOf(s);
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text('Check out ${s.plate}?'),
        content: Text(owing > 0 ? 'The vehicle is leaving. ${money(owing)} is still owing and stays on the Not paid list.' : 'The vehicle is leaving and has paid in full.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Check out')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      final out = await st.checkOut(s);
      if (!mounted) return;
      _toast(out.sent ? '${s.plate} checked out' : '${s.plate} saved on this phone and will be sent later');
      Navigator.pop(context);
    } catch (e) {
      if (mounted) {
        _toast(e.toString());
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final st = context.watch<AppState>();
    final s = _current(st);
    final fee = st.feeOf(s);
    final owing = st.balanceOf(s);
    final times = st.timesNotPaid(s.plate);
    final q = s.status == 'parked' ? st.localQuote(s) : null;
    final lotName = s.lotName ?? st.lot?.name;
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: .85,
      maxChildSize: .95,
      minChildSize: .4,
      builder: (_, scroll) => ListView(controller: scroll, padding: const EdgeInsets.fromLTRB(20, 14, 20, 28), children: [
        Center(child: Container(width: 44, height: 4, decoration: BoxDecoration(color: Brand.muted.withValues(alpha: .5), borderRadius: BorderRadius.circular(4)))),
        const SizedBox(height: 16),
        Row(children: [
          PfVehicleBadge(s.size, box: 52),
          const SizedBox(width: 14),
          Expanded(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(s.plate, maxLines: 1, style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w900, letterSpacing: 1)),
            ),
          ),
        ]),
        const SizedBox(height: 10),
        Wrap(spacing: 6, runSpacing: 4, children: [
          PfChip(sizeLabel(s.size), Brand.accent),
          PfChip(s.status == 'parked' ? 'Parked' : 'Left', Brand.muted),
          if (owing > 0) PfChip('Not paid', Brand.danger),
          if (times > 0) PfChip('Defaulted $times\u00D7', Brand.danger),
          if (s.upfrontDays > 1) PfChip('Paid ${s.upfrontDays} days upfront', Brand.ok),
          if (s.monthly) const PfChip('Monthly', Brand.ok),
          if (s.parkingType == 'day') const PfChip('Day parking', Brand.accent),
          if (s.backdated) const PfChip('Back-dated', Brand.warn),
          if (s.plateSource == 'manual' && !s.backdated) const PfChip('Entered manually', Brand.warn),
        ]),
        const SizedBox(height: 14),
        FutureBuilder<Uint8List?>(
          future: _photo,
          builder: (_, snap) {
            if (snap.connectionState != ConnectionState.done) {
              return const SizedBox(height: 150, child: Center(child: CircularProgressIndicator()));
            }
            if (snap.data == null) return const SizedBox.shrink();
            return ClipRRect(borderRadius: BorderRadius.circular(16), child: Image.memory(snap.data!, fit: BoxFit.cover, height: 190, width: double.infinity));
          },
        ),
        const SizedBox(height: 14),
        if (lotName != null && lotName.isNotEmpty) _line('Parking lot', lotName),
        _line('Checked in', fmtDateTime(s.entryAt)),
        if (s.exitAt != null) _line('Left', fmtDateTime(s.exitAt!)),
        if (q != null) _line('Parked for', fmtDuration(q.minutes)),
        if (s.ownerName != null && s.ownerName!.isNotEmpty) _line('Owner', s.ownerName!),
        if (s.ownerPhone != null && s.ownerPhone!.isNotEmpty) _line('Phone', s.ownerPhone!),
        if (s.checkedInBy != null) _line('Checked in by', s.checkedInBy!),
        const Divider(height: 28),
        _line(s.status == 'parked' ? 'Fee so far' : 'Fee', money(fee)),
        _line('Paid', money(s.paidAmount)),
        if (s.upfrontDays > 1) _line('Paid upfront', '${money(s.upfrontAmount)} for ${s.upfrontDays} days'),
        _line('Still owing', money(owing), color: owing > 0 ? Brand.danger : Brand.ok),
        if (q?.nextIncreaseAt != null && s.parkingType != 'day') _line('Next day starts', fmtDateTime(q!.nextIncreaseAt!)),
        if (s.status == 'parked' && s.billedUntil != null) _line('Billed until', fmtDateTime(s.billedUntil!)),
        const SizedBox(height: 18),
        if (owing > 0) FilledButton.icon(onPressed: _busy ? null : () => _pay(st, s), icon: const Icon(Icons.payments_rounded), label: const Text('Receive payment')),
        if (s.canBillAgain) ...[
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _busy ? null : () => confirmBillAgain(context, s),
            icon: const Icon(Icons.add_card_rounded),
            label: const Text('Bill another day'),
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52), foregroundColor: Brand.warn, side: const BorderSide(color: Brand.warn)),
          ),
        ],
        if (s.status == 'parked') ...[
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _busy ? null : () => _checkOut(st, s),
            icon: const Icon(Icons.logout_rounded),
            label: const Text('Check out (vehicle leaves)'),
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          ),
        ],
      ]),
    );
  }

  Widget _line(String k, String v, {Color? color}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(k, style: const TextStyle(color: Brand.muted)),
          const SizedBox(width: 16),
          // the value takes all the remaining width and is right-aligned, so every value lines up on the right edge
          Expanded(child: Text(v, textAlign: TextAlign.right, style: TextStyle(fontWeight: FontWeight.w700, color: color))),
        ]),
      );
}
