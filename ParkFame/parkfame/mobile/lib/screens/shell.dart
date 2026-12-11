import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../theme.dart';
import 'account_screen.dart';
import 'checkin_screen.dart';
import 'history_screen.dart';
import 'not_paid_screen.dart';
import 'parked_screen.dart';

class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<AppState>().bootstrap();
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();

    if (s.me == null || s.lot == null) {
      if (s.error != null && !s.loading) {
        return Scaffold(
          body: SafeArea(
            child: Center(
              child: Padding(
                padding: const EdgeInsets.all(28),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.cloud_off_rounded, size: 56, color: Brand.muted),
                  const SizedBox(height: 16),
                  Text(s.error!, textAlign: TextAlign.center),
                  const SizedBox(height: 20),
                  FilledButton(onPressed: () => s.bootstrap(), child: const Text('Try again')),
                  const SizedBox(height: 10),
                  TextButton(onPressed: () => AccountScreen.signOut(context), child: const Text('Sign out')),
                ]),
              ),
            ),
          ),
        );
      }
      return const Scaffold(
        body: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            CircularProgressIndicator(),
            SizedBox(height: 16),
            Text('Opening ParkFame...', style: TextStyle(color: Brand.muted)),
          ]),
        ),
      );
    }

    final pages = <Widget>[
      const ParkedScreen(),
      const CheckInScreen(),
      const NotPaidScreen(),
      const HistoryScreen(),
      const AccountScreen(),
    ];

    return Scaffold(
      body: Column(children: [
        _StatusBanner(state: s),
        Expanded(child: IndexedStack(index: _tab, children: pages)),
      ]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          const NavigationDestination(icon: Icon(Icons.local_parking_rounded), label: 'Parked'),
          const NavigationDestination(icon: Icon(Icons.add_a_photo_rounded), label: 'Check in'),
          NavigationDestination(
            icon: Badge(isLabelVisible: s.notPaidCount > 0, label: Text('${s.notPaidCount}'), child: const Icon(Icons.money_off_rounded)),
            label: 'Not paid',
          ),
          const NavigationDestination(icon: Icon(Icons.history_rounded), label: 'History'),
          const NavigationDestination(icon: Icon(Icons.person_rounded), label: 'Account'),
        ],
      ),
    );
  }
}

/// Shows when the phone is offline, when records are waiting to be sent, or when the server refused something.
class _StatusBanner extends StatelessWidget {
  final AppState state;
  const _StatusBanner({required this.state});

  @override
  Widget build(BuildContext context) {
    final items = <Widget>[];
    if (state.offline) {
      items.add(_row(Icons.cloud_off_rounded, 'Offline - working from saved data', Brand.warn));
    }
    if (state.pendingCount > 0) {
      items.add(_row(Icons.sync_rounded, '${state.pendingCount} record(s) waiting to be sent${state.syncing ? ' - sending...' : ''}', Brand.accent,
          action: state.syncing ? null : TextButton(onPressed: () => state.syncPending(), child: const Text('Send now'))));
    }
    for (final m in state.rejected) {
      items.add(_row(Icons.error_outline_rounded, m, Brand.danger, action: TextButton(onPressed: state.dismissRejected, child: const Text('OK'))));
    }
    if (items.isEmpty) return const SizedBox.shrink();
    return SafeArea(bottom: false, child: Column(children: items));
  }

  Widget _row(IconData icon, String text, Color color, {Widget? action}) => Container(
        width: double.infinity,
        color: color.withValues(alpha: .16),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        child: Row(children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: TextStyle(color: color, fontSize: 13, fontWeight: FontWeight.w600))),
          if (action != null) action,
        ]),
      );
}
