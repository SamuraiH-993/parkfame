import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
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
    final list = s.notPaid;
    num total = 0;
    final repeat = <String>{};
    for (final x in list) {
      total += s.balanceOf(x);
      if (s.timesNotPaid(x.plate) > 1) repeat.add(normPlate(x.plate));
    }
    // search by number plate (motorcycles and cars)
    final q = normPlate(_q);
    final shown = q.isEmpty ? list : list.where((x) => normPlate(x.plate).contains(q)).toList();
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
          else
            for (final x in shown) ...[
              SessionTile(s: x, showDefaults: true),
              // the day that was billed has ended: nothing is billed automatically, so staff choose to bill again
              if (x.canBillAgain)
                PfCard(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  borderColor: Brand.warn.withValues(alpha: .5),
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        const Text('Bill another day', style: TextStyle(fontWeight: FontWeight.w700)),
                        Text('Billed day ended ${fmtDateTime(x.billedUntil!)}', style: const TextStyle(color: Brand.muted, fontSize: 12)),
                      ]),
                    ),
                    const SizedBox(width: 12),
                    Switch(value: false, onChanged: (v) {
                      if (v) confirmBillAgain(context, x);
                    }),
                  ]),
                ),
            ],
        ]),
      ),
    );
  }
}
