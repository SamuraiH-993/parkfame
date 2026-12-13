import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets.dart';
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
          PfHeader(s.lot?.name ?? 'Parked', subtitle: s.isAdmin ? '${s.roleLabel}${s.allLots.length > 1 ? ' - ${s.allLots.length} parking lots' : ''}' : null),
          // Cash today: one wide card on top; the figure shrinks to fit if it grows (e.g. UGX 100,000,000)
          PfCard(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 18),
            color: Brand.accent.withValues(alpha: .1),
            borderColor: Brand.accent.withValues(alpha: .35),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Cash today (18-hour day)', style: TextStyle(color: Brand.muted, fontSize: 13, fontWeight: FontWeight.w600)),
              const SizedBox(height: 6),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(money(s.collectedToday), maxLines: 1, style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w900, letterSpacing: -.5, color: Brand.accent)),
              ),
              if (s.dayWindowLabel != null) ...[
                const SizedBox(height: 6),
                Text(s.dayWindowLabel!, style: const TextStyle(color: Brand.muted, fontSize: 12)),
              ],
            ]),
          ),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: PfStat('Parked', '${s.parkedScreen.length}')),
            const SizedBox(width: 10),
            Expanded(child: PfStat('Left today', '${s.checkOutsToday}')),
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
            const PfEmpty(Icons.local_parking_rounded, 'No vehicles parked.')
          else
            for (final x in list) SessionTile(s: x),
        ]),
      ),
    );
  }
}
