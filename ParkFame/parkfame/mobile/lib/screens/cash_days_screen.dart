import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../api_service.dart';
import '../app_state.dart';
import '../models.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets.dart';

/// Cash for any past day. A "day" is an 18-hour session that starts with its first check-in, so it is listed under the
/// date it started. Only admins reach this screen (Account > Cash by day).
class CashDaysScreen extends StatefulWidget {
  const CashDaysScreen({super.key});
  @override
  State<CashDaysScreen> createState() => _CashDaysScreenState();
}

class _CashDaysScreenState extends State<CashDaysScreen> {
  late DateTime _from;
  late DateTime _to;
  String _lotId = ''; // '' = every parking lot this account manages
  bool _loading = true;
  String? _error;
  num _total = 0;
  List<Map<String, dynamic>> _days = [];

  static DateTime _today() {
    final n = DateTime.now();
    return DateTime(n.year, n.month, n.day);
  }

  static DateTime _shift(DateTime d, int days) => DateTime(d.year, d.month, d.day + days);

  @override
  void initState() {
    super.initState();
    _to = _today();
    _from = _shift(_to, -6);
    _lotId = context.read<AppState>().lot?.id ?? '';
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final r = await context.read<AppState>().api.cashDays(_from, _to, lotId: _lotId.isEmpty ? null : _lotId);
      if (!mounted) return;
      setState(() {
        _total = (r['total'] as num?) ?? 0;
        _days = [for (final d in (r['days'] as List? ?? [])) Map<String, dynamic>.from(d as Map)];
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e is ApiException ? e.message : 'Could not load the cash. Check your connection and try again.';
        _loading = false;
      });
    }
  }

  void _setRange(DateTime from, DateTime to) {
    _from = from;
    _to = to;
    _load();
  }

  Future<void> _pickOne() async {
    final d = await showDatePicker(context: context, initialDate: _to, firstDate: DateTime(2024), lastDate: _today());
    if (d != null) _setRange(DateTime(d.year, d.month, d.day), DateTime(d.year, d.month, d.day));
  }

  Future<void> _pickRange() async {
    final r = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2024),
      lastDate: _today(),
      initialDateRange: DateTimeRange(start: _from, end: _to),
    );
    if (r != null) _setRange(DateTime(r.start.year, r.start.month, r.start.day), DateTime(r.end.year, r.end.month, r.end.day));
  }

  String get _rangeLabel {
    final f = DateFormat('d MMM yyyy');
    return _from == _to ? f.format(_from) : '${f.format(_from)} - ${f.format(_to)}';
  }

  Widget _preset(String label, int fromBack, int toBack) {
    final f = _shift(_today(), -fromBack);
    final t = _shift(_today(), -toBack);
    final on = _from == f && _to == t;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: on,
        onSelected: (_) => _setRange(f, t),
        selectedColor: Brand.accent.withValues(alpha: .2),
        backgroundColor: Brand.surface,
        side: BorderSide(color: on ? Brand.accent : Brand.line),
        labelStyle: TextStyle(color: on ? Brand.accent : Brand.text, fontWeight: FontWeight.w700),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final several = s.allLots.length > 1;
    final showLot = several && _lotId.isEmpty;
    final checkIns = _days.fold<int>(0, (t, d) => t + ((d['checkIns'] as num?)?.toInt() ?? 0));
    return Scaffold(
      appBar: AppBar(),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _load,
          child: ListView(padding: const EdgeInsets.all(16), children: [
            PfHeader('Cash by day', subtitle: 'A day is an 18-hour session that starts with its first check-in.'),
            if (several)
              PfCard(
                margin: const EdgeInsets.only(bottom: 12),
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
                        value: _lotId,
                        items: [
                          const DropdownMenuItem(value: '', alignment: Alignment.centerRight, child: Text('All parking lots', style: TextStyle(fontWeight: FontWeight.w700))),
                          for (final Lot l in s.allLots) DropdownMenuItem(value: l.id, alignment: Alignment.centerRight, child: Text(l.name, style: const TextStyle(fontWeight: FontWeight.w700))),
                        ],
                        onChanged: (v) {
                          if (v == null) return;
                          _lotId = v;
                          _load();
                        },
                      ),
                    ),
                  ),
                ]),
              ),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: [
                _preset('Today', 0, 0),
                _preset('Yesterday', 1, 1),
                _preset('7 days', 6, 0),
                _preset('30 days', 29, 0),
                _preset('90 days', 89, 0),
              ]),
            ),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _pickOne,
                  icon: const Icon(Icons.event_rounded),
                  label: const Text('Pick a date'),
                  style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48), foregroundColor: Brand.text, side: const BorderSide(color: Brand.line)),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _pickRange,
                  icon: const Icon(Icons.date_range_rounded),
                  label: const Text('Pick a range'),
                  style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48), foregroundColor: Brand.text, side: const BorderSide(color: Brand.line)),
                ),
              ),
            ]),
            const SizedBox(height: 14),
            PfCard(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 18),
              color: Brand.accent.withValues(alpha: .1),
              borderColor: Brand.accent.withValues(alpha: .35),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(_rangeLabel, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Brand.muted, fontSize: 13, fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(_loading ? '...' : money(_total), maxLines: 1, style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w900, letterSpacing: -.5, color: Brand.accent)),
                ),
                const SizedBox(height: 6),
                Text(_loading ? 'Loading' : '${_days.length} ${_days.length == 1 ? 'day' : 'days'}, $checkIns check-ins', style: const TextStyle(color: Brand.muted, fontSize: 12)),
              ]),
            ),
            const SizedBox(height: 12),
            if (_error != null)
              PfCard(
                borderColor: Brand.danger.withValues(alpha: .5),
                child: Text(_error!, style: const TextStyle(color: Brand.danger)),
              )
            else if (_loading && _days.isEmpty)
              const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator()))
            else if (_days.isEmpty)
              const PfEmpty(Icons.event_busy_rounded, 'No day started on the chosen dates.')
            else
              for (final d in _days) _dayCard(d, showLot),
          ]),
        ),
      ),
    );
  }

  Widget _dayCard(Map<String, dynamic> d, bool showLot) {
    final start = DateTime.parse(d['start'] as String).toLocal();
    final end = DateTime.parse(d['end'] as String).toLocal();
    final cash = (d['cash'] as num?) ?? 0;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => _showDay(d, start, end),
        child: PfCard(
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(fmtDateTime(start), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 2),
                Text('to ${fmtDateTime(end)}', style: const TextStyle(color: Brand.muted, fontSize: 12)),
                if (showLot && (d['lotName'] as String? ?? '').isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(d['lotName'] as String, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Brand.muted, fontSize: 12)),
                ],
                const SizedBox(height: 6),
                Text('${d['checkIns']} in, ${d['left']} left', style: const TextStyle(color: Brand.muted, fontSize: 12)),
              ]),
            ),
            const SizedBox(width: 12),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 150),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerRight,
                child: Text(money(cash), maxLines: 1, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: Brand.accent)),
              ),
            ),
          ]),
        ),
      ),
    );
  }

  Future<void> _showDay(Map<String, dynamic> d, DateTime start, DateTime end) {
    final by = [for (final a in (d['byAttendant'] as List? ?? [])) Map<String, dynamic>.from(a as Map)];
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Brand.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      builder: (_) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text('Day of ${fmtDateTime(start)}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text('${d['lotName'] ?? ''}  ${fmtDateTime(start)} to ${fmtDateTime(end)}', style: const TextStyle(color: Brand.muted, fontSize: 13)),
            const SizedBox(height: 16),
            PfCard(
              color: Brand.accent.withValues(alpha: .1),
              borderColor: Brand.accent.withValues(alpha: .35),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Cash', style: TextStyle(color: Brand.muted, fontSize: 13, fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(money((d['cash'] as num?) ?? 0), maxLines: 1, style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w900, color: Brand.accent)),
                ),
              ]),
            ),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: PfStat('Check-ins', '${d['checkIns']}')),
              const SizedBox(width: 10),
              Expanded(child: PfStat('Left', '${d['left']}')),
              const SizedBox(width: 10),
              Expanded(child: PfStat('Manual', '${d['manualEntries']}')),
            ]),
            const SizedBox(height: 16),
            const Text('Cash by attendant', style: TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            if (by.isEmpty)
              const Text('No payments on this day.', style: TextStyle(color: Brand.muted))
            else
              for (final a in by)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${a['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        Text('${a['cars']} payments', style: const TextStyle(color: Brand.muted, fontSize: 12)),
                      ]),
                    ),
                    const SizedBox(width: 12),
                    Text(money((a['revenue'] as num?) ?? 0), style: const TextStyle(fontWeight: FontWeight.w800)),
                  ]),
                ),
          ]),
        ),
      ),
    );
  }
}
