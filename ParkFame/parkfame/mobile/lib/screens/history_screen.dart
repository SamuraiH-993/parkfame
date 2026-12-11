import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../theme.dart';
import '../utils.dart';
import 'session_sheet.dart';

class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key});
  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final list = s.history.where((x) => _q.isEmpty || normPlate(x.plate).contains(normPlate(_q))).toList();
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: s.refresh,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          const Text('History', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          const Text('Vehicles that left in the last 2 days.', style: TextStyle(color: Brand.muted, fontSize: 12)),
          const SizedBox(height: 12),
          TextField(
            onChanged: (v) => setState(() => _q = v),
            textCapitalization: TextCapitalization.characters,
            decoration: const InputDecoration(hintText: 'Search plate', prefixIcon: Icon(Icons.search_rounded)),
          ),
          const SizedBox(height: 14),
          if (list.isEmpty)
            const Padding(padding: EdgeInsets.only(top: 50), child: Center(child: Text('Nothing here yet.', style: TextStyle(color: Brand.muted))))
          else
            for (final x in list) SessionTile(s: x),
        ]),
      ),
    );
  }
}
