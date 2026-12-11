import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../theme.dart';
import '../utils.dart';
import 'session_sheet.dart';

class ParkedScreen extends StatefulWidget {
  const ParkedScreen({super.key});
  @override
  State<ParkedScreen> createState() => _ParkedScreenState();
}

class _ParkedScreenState extends State<ParkedScreen> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final list = s.parkedScreen.where((x) => _q.isEmpty || normPlate(x.plate).contains(normPlate(_q))).toList();
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: s.refresh,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Text(s.lot?.name ?? 'Parked', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: _stat('Parked', '${s.parkedScreen.length}')),
            const SizedBox(width: 10),
            Expanded(child: _stat('Cash today', money(s.collectedToday))),
            const SizedBox(width: 10),
            Expanded(child: _stat('Left today', '${s.checkOutsToday}')),
          ]),
          const SizedBox(height: 14),
          TextField(
            onChanged: (v) => setState(() => _q = v),
            textCapitalization: TextCapitalization.characters,
            decoration: const InputDecoration(hintText: 'Search plate', prefixIcon: Icon(Icons.search_rounded)),
          ),
          if (s.movedToNotPaidCount > 0) ...[
            const SizedBox(height: 10),
            Text('${s.movedToNotPaidCount} unpaid vehicle(s) from an earlier day are on the Not paid tab.', style: const TextStyle(color: Brand.warn, fontSize: 12)),
          ],
          const SizedBox(height: 14),
          if (list.isEmpty)
            const Padding(padding: EdgeInsets.only(top: 50), child: Center(child: Text('No vehicles parked.', style: TextStyle(color: Brand.muted))))
          else
            for (final x in list) SessionTile(s: x),
        ]),
      ),
    );
  }

  Widget _stat(String k, String v) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: Brand.surface, borderRadius: BorderRadius.circular(14)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(k, style: const TextStyle(color: Brand.muted, fontSize: 11)),
          const SizedBox(height: 4),
          FittedBox(fit: BoxFit.scaleDown, child: Text(v, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800))),
        ]),
      );
}
