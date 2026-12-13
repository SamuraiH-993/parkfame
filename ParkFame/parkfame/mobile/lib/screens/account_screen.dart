import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../app_state.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'cash_days_screen.dart';
import 'monthly_screen.dart';

class AccountScreen extends StatelessWidget {
  const AccountScreen({super.key});

  static Future<void> signOut(BuildContext context) async {
    context.read<AppState>().reset();
    await Supabase.instance.client.auth.signOut();
  }

  /// Warns first if records are still waiting to be sent.
  static Future<void> confirmSignOut(BuildContext context) async {
    final s = context.read<AppState>();
    if (s.pendingCount > 0) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('Records not sent yet'),
          content: Text('${s.pendingCount} record(s) are saved on this phone and have not been sent. They stay safe and will send when you sign in again with a connection. Sign out anyway?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
            TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Sign out')),
          ],
        ),
      );
      if (ok != true || !context.mounted) return;
    }
    await signOut(context);
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    return SafeArea(
      child: ListView(padding: const EdgeInsets.all(16), children: [
        const PfHeader('Account'),
        PfCard(
          padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 16),
          child: Column(children: [
            CircleAvatar(
              radius: 40,
              backgroundColor: Brand.accent,
              child: Text(s.name.isEmpty ? '?' : s.name[0].toUpperCase(), style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w900, color: Brand.navy)),
            ),
            const SizedBox(height: 14),
            Text(s.name, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 2),
            Text(s.email, style: const TextStyle(color: Brand.muted)),
            const SizedBox(height: 10),
            PfChip(s.roleLabel, s.role == 'admin' ? Brand.accent : Brand.muted),
          ]),
        ),
        const SizedBox(height: 14),
        if (s.isAdmin && s.allLots.length > 1) _lotPicker(s) else _tile(Icons.place_rounded, 'Parking lot', s.lot?.name ?? '-'),
        _tile(Icons.badge_rounded, 'Role', s.roleLabel),
        _tile(Icons.timer_rounded, 'Billing', '18 hours a day'),
        if (s.isAdmin)
          PfCard(
            margin: const EdgeInsets.only(bottom: 10),
            padding: EdgeInsets.zero,
            child: ListTile(
              leading: const Icon(Icons.event_note_rounded, color: Brand.accent),
              title: const Text('Cash by day', style: TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('See the cash of any past day', style: TextStyle(color: Brand.muted, fontSize: 12)),
              trailing: const Icon(Icons.chevron_right_rounded, color: Brand.muted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CashDaysScreen())),
            ),
          ),
        if (s.isAdmin)
          PfCard(
            margin: const EdgeInsets.only(bottom: 10),
            padding: EdgeInsets.zero,
            child: ListTile(
              leading: const Icon(Icons.event_repeat_rounded, color: Brand.accent),
              title: const Text('Monthly vehicles', style: TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('Bill each month: UGX 2,000 a day', style: TextStyle(color: Brand.muted, fontSize: 12)),
              trailing: const Icon(Icons.chevron_right_rounded, color: Brand.muted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const MonthlyScreen())),
            ),
          ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: () => confirmSignOut(context),
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Sign out'),
          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52), foregroundColor: Brand.danger, side: const BorderSide(color: Brand.danger)),
        ),
        const SizedBox(height: 18),
        const Center(child: Text('ParkFame v1.0.0', style: TextStyle(color: Brand.muted, fontSize: 12))),
      ]),
    );
  }

  Widget _lotPicker(AppState s) => PfCard(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        child: Row(children: [
          const Icon(Icons.place_rounded, color: Brand.accent),
          const SizedBox(width: 14),
          const Text('Parking lot', style: TextStyle(color: Brand.muted)),
          const SizedBox(width: 12),
          Expanded(
            child: DropdownButtonHideUnderline(
              child: DropdownButton<String>(
                isExpanded: true,
                alignment: Alignment.centerRight,
                dropdownColor: Brand.surface2,
                value: s.lot?.id,
                items: [for (final Lot l in s.allLots) DropdownMenuItem(value: l.id, alignment: Alignment.centerRight, child: Text(l.name, style: const TextStyle(fontWeight: FontWeight.w700)))],
                onChanged: (id) {
                  if (id != null) s.selectLot(s.allLots.firstWhere((l) => l.id == id));
                },
              ),
            ),
          ),
        ]),
      );

  Widget _tile(IconData i, String k, String v) => PfCard(
        margin: const EdgeInsets.only(bottom: 10),
        child: Row(children: [
          Icon(i, color: Brand.accent),
          const SizedBox(width: 14),
          Text(k, style: const TextStyle(color: Brand.muted)),
          const SizedBox(width: 16),
          Expanded(child: Text(v, textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w700))),
        ]),
      );
}
