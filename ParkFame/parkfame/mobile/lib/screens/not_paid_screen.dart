import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../models.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets.dart';
import 'session_sheet.dart';

class NotPaidScreen extends StatefulWidget {
  const NotPaidScreen({super.key});
  @override
  State<NotPaidScreen> createState() => _NotPaidScreenState();
}

class _NotPaidScreenState extends State<NotPaidScreen> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    // newest debts on top
    final list = [...s.notPaid]..sort((a, b) => b.entryAt.compareTo(a.entryAt));
    num total = 0;
    final repeat = <String>{};
    for (final x in list) {
      total += s.balanceOf(x);
      if (s.timesNotPaid(x.plate) > 1) repeat.add(normPlate(x.plate));
    }
    // search by number plate (motorcycles and cars)
    final q = normPlate(_q);
    final shown = q.isEmpty ? list : list.where((x) => normPlate(x.plate).contains(q)).toList();
    // group by the day (8 PM to 1 PM session) the debt comes from; newest day first
    final byDay = <DateTime, List<ParkSession>>{};
    final dayTotals = <DateTime, num>{};
    for (final x in list) {
      final d = sessionDayStart(x.dayStart ?? x.entryAt);
      (byDay[d] ??= []).add(x);
      dayTotals[d] = (dayTotals[d] ?? 0) + s.balanceOf(x);
    }
    final dayKeys = byDay.keys.toList()..sort((a, b) => b.compareTo(a));
    final shownByDay = <DateTime, List<ParkSession>>{};
    for (final x in shown) {
      (shownByDay[sessionDayStart(x.dayStart ?? x.entryAt)] ??= []).add(x);
    }
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: s.refresh,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          const PfHeader('Not paid', subtitle: 'Vehicles that still owe money. The tag shows how many times a vehicle has defaulted.'),
          PfCard(
            child: Row(children: [
              const Icon(Icons.money_off_rounded, color: Brand.danger),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${list.length} vehicle${list.length == 1 ? '' : 's'} owe', style: const TextStyle(color: Brand.muted)),
                  if (repeat.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text('${repeat.length} repeat defaulter${repeat.length == 1 ? '' : 's'}', style: const TextStyle(color: Brand.warn, fontSize: 12, fontWeight: FontWeight.w700)),
                    ),
                ]),
              ),
              const SizedBox(width: 12),
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerRight,
                  child: Text(money(total), maxLines: 1, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Brand.danger)),
                ),
              ),
            ]),
          ),
          const SizedBox(height: 14),
          TextField(
            onChanged: (v) => setState(() => _q = v),
            textCapitalization: TextCapitalization.characters,
            decoration: const InputDecoration(hintText: 'Search plate', prefixIcon: Icon(Icons.search_rounded)),
          ),
          const SizedBox(height: 14),
          if (list.isEmpty)
            const PfEmpty(Icons.verified_rounded, 'Everyone has paid.')
          else if (shown.isEmpty)
            const PfEmpty(Icons.search_off_rounded, 'No unpaid vehicle with that plate.')
          else ...[
            // one block per day (session): its vehicles, then that day's total
            for (final day in dayKeys) ...[
              if (shownByDay[day] != null) ...[
                _DayHeader(day: day, count: byDay[day]!.length, total: dayTotals[day]!),
                for (final x in shownByDay[day]!) SessionTile(s: x, showDefaults: true, showBillAgain: true),
                const SizedBox(height: 6),
              ],
            ],
            // grand total of every day for the whole lot (not affected by the search)
            PfCard(
              borderColor: Brand.danger.withValues(alpha: .5),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('Grand total', style: TextStyle(fontWeight: FontWeight.w800)),
                    Text('${dayKeys.length} day${dayKeys.length == 1 ? '' : 's'}, ${list.length} vehicle${list.length == 1 ? '' : 's'}', style: const TextStyle(color: Brand.muted, fontSize: 12)),
                  ]),
                ),
                const SizedBox(width: 12),
                Flexible(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerRight,
                    child: Text(money(total), maxLines: 1, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Brand.danger)),
                  ),
                ),
              ]),
            ),
          ],
        ]),
      ),
    );
  }
}

/// "Sun, 13 Dec" + how many vehicles owe from that day + that day's total.
class _DayHeader extends StatelessWidget {
  final DateTime day;
  final int count;
  final num total;
  const _DayHeader({required this.day, required this.count, required this.total});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 6, 4, 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(fmtSessionDay(day), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
            Text('$count vehicle${count == 1 ? '' : 's'}  -  8 PM to 1 PM', style: const TextStyle(color: Brand.muted, fontSize: 12)),
          ]),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerRight,
            child: Text('Day total  ${money(total)}', maxLines: 1, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: Brand.danger)),
          ),
        ),
      ]),
    );
  }
}
