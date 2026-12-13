import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_service.dart';
import '../app_state.dart';
import '../models.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets.dart';

const _months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/// Monthly vehicles: every vehicle is billed UGX 2,000 for each day of the month (31 days = 62,000). The total of any
/// month can be edited, for example when the car did not stay on some days. Only admins reach this screen
/// (Account > Monthly vehicles).
class MonthlyScreen extends StatefulWidget {
  const MonthlyScreen({super.key});
  @override
  State<MonthlyScreen> createState() => _MonthlyScreenState();
}

class _MonthlyScreenState extends State<MonthlyScreen> {
  late DateTime _month;
  String _lotId = '';
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _data;

  static DateTime _thisMonth() {
    final n = DateTime.now();
    return DateTime(n.year, n.month, 1);
  }

  String get _key => '${_month.year}-${_month.month.toString().padLeft(2, '0')}';
  String get _label => '${_months[_month.month - 1]} ${_month.year}';

  @override
  void initState() {
    super.initState();
    _month = _thisMonth();
    _lotId = context.read<AppState>().lot?.id ?? '';
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final r = await context.read<AppState>().api.monthlyBills(_key, lotId: _lotId.isEmpty ? null : _lotId);
      if (!mounted) return;
      setState(() {
        _data = r;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e is ApiException ? e.message : 'Could not load the monthly vehicles. Check your connection and try again.';
        _loading = false;
      });
    }
  }

  void _shift(int by) {
    _month = DateTime(_month.year, _month.month + by, 1);
    _load();
  }

  List<Map<String, dynamic>> get _items => [for (final i in (_data?['items'] as List? ?? [])) Map<String, dynamic>.from(i as Map)];

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final several = s.allLots.length > 1;
    final showLot = several && _lotId.isEmpty;
    final items = _items;
    final days = (_data?['days'] as num?)?.toInt() ?? 0;
    final rate = (_data?['ratePerDay'] as num?) ?? 2000;
    final computed = (_data?['computed'] as num?) ?? 0;
    final total = (_data?['total'] as num?) ?? 0;
    final paidTotal = (_data?['paidTotal'] as num?) ?? 0;
    final canNext = _month.isBefore(_thisMonth());
    return Scaffold(
      appBar: AppBar(),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _add,
        icon: const Icon(Icons.add_rounded),
        label: const Text('Add monthly vehicle'),
      ),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _load,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 90), children: [
            const PfHeader('Monthly vehicles', subtitle: 'Billed UGX 2,000 for every day of the month. You can edit the total of any month.'),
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
                          const DropdownMenuItem<String>(value: '', alignment: Alignment.centerRight, child: Text('All parking lots', style: TextStyle(fontWeight: FontWeight.w700))),
                          for (final Lot l in s.allLots) DropdownMenuItem<String>(value: l.id, alignment: Alignment.centerRight, child: Text(l.name, style: const TextStyle(fontWeight: FontWeight.w700))),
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
            PfCard(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
              child: Row(children: [
                IconButton(onPressed: () => _shift(-1), icon: const Icon(Icons.chevron_left_rounded)),
                Expanded(
                  child: Column(children: [
                    Text(_label, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                    if (_data != null) Text('$days days x ${money(rate)} = ${money(computed)} each', style: const TextStyle(color: Brand.muted, fontSize: 12)),
                  ]),
                ),
                IconButton(onPressed: canNext ? () => _shift(1) : null, icon: const Icon(Icons.chevron_right_rounded)),
              ]),
            ),
            const SizedBox(height: 12),
            PfCard(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 18),
              color: Brand.accent.withValues(alpha: .1),
              borderColor: Brand.accent.withValues(alpha: .35),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Billed for $_label', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Brand.muted, fontSize: 13, fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(_data == null ? '...' : money(total), maxLines: 1, style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w900, letterSpacing: -.5, color: Brand.accent)),
                ),
                const SizedBox(height: 6),
                Text(_data == null ? 'Loading' : '${items.length} ${items.length == 1 ? 'vehicle' : 'vehicles'}, ${money(paidTotal)} paid, ${money(total - paidTotal)} to pay',
                    style: const TextStyle(color: Brand.muted, fontSize: 12)),
              ]),
            ),
            const SizedBox(height: 12),
            if (_error != null)
              PfCard(borderColor: Brand.danger.withValues(alpha: .5), child: Text(_error!, style: const TextStyle(color: Brand.danger)))
            else if (_loading && _data == null)
              const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator()))
            else if (items.isEmpty)
              const PfEmpty(Icons.event_repeat_rounded, 'No monthly vehicles yet. Tap "Add monthly vehicle".')
            else
              for (final m in items) _card(m, showLot),
          ]),
        ),
      ),
    );
  }

  Widget _card(Map<String, dynamic> m, bool showLot) {
    final paid = m['paid'] == true;
    final edited = m['edited'] == true;
    final owner = (m['ownerName'] as String?) ?? '';
    final phone = (m['ownerPhone'] as String?) ?? '';
    final note = (m['note'] as String?) ?? '';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => _edit(m),
        child: PfCard(
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text('${m['plate']}', maxLines: 1, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, letterSpacing: .5)),
                ),
                if (owner.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 2), child: Text(owner, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Brand.muted, fontSize: 12))),
                if (phone.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 2), child: Text(phone, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Brand.muted, fontSize: 12))),
                if (showLot && (m['lotName'] as String? ?? '').isNotEmpty)
                  Padding(padding: const EdgeInsets.only(top: 2), child: Text(m['lotName'] as String, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Brand.muted, fontSize: 12))),
                const SizedBox(height: 6),
                Wrap(spacing: 6, runSpacing: 4, children: [
                  PfChip(paid ? 'Paid' : 'Not paid', paid ? Brand.ok : Brand.warn),
                  if (edited) const PfChip('Edited', Brand.accent),
                ]),
                if (note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(note, style: const TextStyle(color: Brand.muted, fontSize: 12))),
              ]),
            ),
            const SizedBox(width: 12),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 150),
              child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerRight,
                  child: Text(money((m['total'] as num?) ?? 0), maxLines: 1, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: Brand.accent)),
                ),
                if (edited)
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerRight,
                    child: Text('was ${money((m['computed'] as num?) ?? 0)}', maxLines: 1, style: const TextStyle(color: Brand.muted, fontSize: 12)),
                  ),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  Future<void> _add() async {
    final s = context.read<AppState>();
    final lots = s.allLots;
    if (lots.isEmpty) return;
    final String initial = (_lotId.isNotEmpty && lots.any((l) => l.id == _lotId)) ? _lotId : (s.lot?.id ?? lots.first.id);
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Brand.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      builder: (_) => _AddSheet(lots: lots, initialLotId: initial),
    );
    if (saved == true) {
      if (!mounted) return;
      context.read<AppState>().refresh(); // so a monthly vehicle is tagged at check-in
      _load();
    }
  }

  Future<void> _edit(Map<String, dynamic> m) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Brand.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      builder: (_) => _BillSheet(item: m, month: _key, label: _label, days: (_data?['days'] as num?)?.toInt() ?? 0, rate: (_data?['ratePerDay'] as num?) ?? 2000),
    );
    if (saved == true) {
      if (!mounted) return;
      context.read<AppState>().refresh();
      _load();
    }
  }
}

class _BillSheet extends StatefulWidget {
  final Map<String, dynamic> item;
  final String month;
  final String label;
  final int days;
  final num rate;
  const _BillSheet({required this.item, required this.month, required this.label, required this.days, required this.rate});
  @override
  State<_BillSheet> createState() => _BillSheetState();
}

class _BillSheetState extends State<_BillSheet> {
  late final TextEditingController _total;
  late final TextEditingController _note;
  late bool _paid;
  bool _busy = false;
  String? _err;

  num get _computed => (widget.item['computed'] as num?) ?? 0;

  @override
  void initState() {
    super.initState();
    _total = TextEditingController(text: ((widget.item['total'] as num?) ?? 0).toStringAsFixed(0));
    _note = TextEditingController(text: (widget.item['note'] as String?) ?? '');
    _paid = widget.item['paid'] == true;
  }

  @override
  void dispose() {
    _total.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _save({bool reset = false}) async {
    final n = int.tryParse(_total.text.trim().replaceAll(',', ''));
    if (!reset && (n == null || n < 0)) {
      setState(() => _err = 'Enter a total of 0 or more.');
      return;
    }
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      await context.read<AppState>().api.saveMonthlyBill(
            widget.item['id'] as String,
            widget.month,
            total: (reset || n == _computed) ? null : n,
            note: _note.text.trim(),
            paid: _paid,
          );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _err = e is ApiException ? e.message : 'Could not save. Check your connection and try again.';
          _busy = false;
        });
      }
    }
  }

  Future<void> _remove() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Remove monthly vehicle?'),
        content: Text('${widget.item['plate']} will no longer be a monthly vehicle. Its bills are deleted with it.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Remove')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      await context.read<AppState>().api.removeMonthly(widget.item['id'] as String);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _err = e is ApiException ? e.message : 'Could not remove it. Check your connection and try again.';
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text('${widget.item['plate']}', maxLines: 1, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900, letterSpacing: 1)),
            ),
            const SizedBox(height: 4),
            Text('${widget.label}: ${widget.days} days x ${money(widget.rate)} = ${money(_computed)}', style: const TextStyle(color: Brand.muted, fontSize: 13)),
            if (((widget.item['ownerName'] as String?) ?? '').isNotEmpty || ((widget.item['ownerPhone'] as String?) ?? '').isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  [for (final k in ['ownerName', 'ownerPhone']) if (((widget.item[k] as String?) ?? '').isNotEmpty) widget.item[k] as String].join('  -  '),
                  style: const TextStyle(color: Brand.muted, fontSize: 13),
                ),
              ),
            const SizedBox(height: 16),
            TextField(
              controller: _total,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Total for the month (UGX)', prefixIcon: Icon(Icons.payments_rounded)),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _note,
              maxLength: 200,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Reason for the change (optional)', hintText: 'e.g. the car was away for 3 days', prefixIcon: Icon(Icons.edit_note_rounded)),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: _paid,
              onChanged: (v) => setState(() => _paid = v),
              title: const Text('This month has been paid', style: TextStyle(fontWeight: FontWeight.w700)),
            ),
            if (_err != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_err!, style: const TextStyle(color: Brand.danger))),
            FilledButton(onPressed: _busy ? null : () => _save(), child: Text(_busy ? 'Saving...' : 'Save')),
            const SizedBox(height: 10),
            OutlinedButton(
              onPressed: _busy ? null : () => _save(reset: true),
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
              child: Text('Reset to ${money(_computed)}'),
            ),
            const SizedBox(height: 6),
            TextButton.icon(
              onPressed: _busy ? null : _remove,
              icon: const Icon(Icons.delete_outline_rounded, color: Brand.danger),
              label: const Text('Remove from monthly vehicles', style: TextStyle(color: Brand.danger)),
            ),
          ]),
        ),
      ),
    );
  }
}

/// Adds a monthly vehicle (or renews it when the plate is already registered in that lot).
class _AddSheet extends StatefulWidget {
  final List<Lot> lots;
  final String initialLotId;
  const _AddSheet({required this.lots, required this.initialLotId});
  @override
  State<_AddSheet> createState() => _AddSheetState();
}

class _AddSheetState extends State<_AddSheet> {
  final _plate = TextEditingController();
  final _owner = TextEditingController();
  final _phone = TextEditingController();
  late String _lotId;
  bool _busy = false;
  String? _err;

  @override
  void initState() {
    super.initState();
    _lotId = widget.initialLotId;
  }

  @override
  void dispose() {
    _plate.dispose();
    _owner.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final plate = normPlate(_plate.text);
    if (plate.isEmpty) {
      setState(() => _err = 'Type the number plate.');
      return;
    }
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      await context.read<AppState>().api.addMonthly(_lotId, plate, ownerName: _owner.text.trim(), ownerPhone: _phone.text.trim());
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _err = e is ApiException ? e.message : 'Could not save. Check your connection and try again.';
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            const Text('Add monthly vehicle', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            const Text('It is billed UGX 2,000 for every day of the month, and its visits are not charged one by one.', style: TextStyle(color: Brand.muted, fontSize: 13)),
            const SizedBox(height: 16),
            if (widget.lots.length > 1) ...[
              DropdownButtonFormField<String>(
                value: _lotId,
                dropdownColor: Brand.surface2,
                decoration: const InputDecoration(labelText: 'Parking lot', prefixIcon: Icon(Icons.place_rounded)),
                items: [for (final Lot l in widget.lots) DropdownMenuItem<String>(value: l.id, child: Text(l.name))],
                onChanged: (v) {
                  if (v != null) setState(() => _lotId = v);
                },
              ),
              const SizedBox(height: 10),
            ],
            TextField(
              controller: _plate,
              textCapitalization: TextCapitalization.characters,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, letterSpacing: 1.5),
              decoration: const InputDecoration(labelText: 'Number plate', prefixIcon: Icon(Icons.pin_rounded)),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _owner,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(labelText: 'Owner name (optional)', prefixIcon: Icon(Icons.person_outline_rounded)),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              maxLength: 30,
              decoration: const InputDecoration(labelText: 'Owner phone (optional)', prefixIcon: Icon(Icons.phone_outlined), counterText: ''),
            ),
            if (_err != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_err!, style: const TextStyle(color: Brand.danger))),
            const SizedBox(height: 16),
            FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'Saving...' : 'Save')),
          ]),
        ),
      ),
    );
  }
}
