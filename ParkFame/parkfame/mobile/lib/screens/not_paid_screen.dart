import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../theme.dart';
import '../utils.dart';
import 'session_sheet.dart';

class NotPaidScreen extends StatelessWidget {
  const NotPaidScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final list = s.notPaid;
    num total = 0;
    for (final x in list) {
      total += s.balanceOf(x);
    }
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: s.refresh,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          const Text('Not paid', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: Brand.surface, borderRadius: BorderRadius.circular(16)),
            child: Row(children: [
              const Icon(Icons.money_off_rounded, color: Brand.danger),
              const SizedBox(width: 12),
              Expanded(child: Text('${list.length} vehicle(s) owe', style: const TextStyle(color: Brand.muted))),
              Text(money(total), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Brand.danger)),
            ]),
          ),
          const SizedBox(height: 14),
          if (list.isEmpty)
            const Padding(padding: EdgeInsets.only(top: 50), child: Center(child: Text('Everyone has paid. 🎉', style: TextStyle(color: Brand.muted))))
          else
            for (final x in list) SessionTile(s: x),
        ]),
      ),
    );
  }
}
