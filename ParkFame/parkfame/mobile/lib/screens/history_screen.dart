import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../utils.dart';
import '../widgets.dart';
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
          const PfHeader('History', subtitle: 'Vehicles that left in the last 2 days.'),
          TextField(
            onChanged: (v) => setState(() => _q = v),
            textCapitalization: TextCapitalization.characters,
            decoration: const InputDecoration(hintText: 'Search plate', prefixIcon: Icon(Icons.search_rounded)),
          ),
          const SizedBox(height: 14),
          if (list.isEmpty)
            const PfEmpty(Icons.history_rounded, 'Nothing here yet.')
          else
            for (final x in list) SessionTile(s: x),
        ]),
      ),
    );
  }
}
