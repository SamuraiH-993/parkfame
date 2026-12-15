import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../app_state.dart';
import '../theme.dart';
import '../utils.dart';
import '../widgets.dart';

/// Check in, in three steps:
///   1. choose Motorcycle or Car
///   2. scan the number plate (scan once, scan again, then type it manually and check it against the photo)
///   3. owner name and phone (both optional)
class CheckInScreen extends StatefulWidget {
  const CheckInScreen({super.key});
  @override
  State<CheckInScreen> createState() => _CheckInScreenState();
}

class _CheckInScreenState extends State<CheckInScreen> {
  final _picker = ImagePicker();
  final _plate = TextEditingController();
  final _plateFocus = FocusNode();
  final _owner = TextEditingController();
  final _phone = TextEditingController();
  final _amount = TextEditingController(); // cash received now; empty = one day. More than one day's fee = days paid upfront
  static const int _maxUpfrontDays = 31;

  /// From this many scans on (the first scan and one rescan) the plate is entered manually.
  static const int _maxScans = 2;

  Uint8List? _photo;
  String? _detected; // what the scanner read (null = nothing found)
  int _scans = 0; // how many photos were scanned for this vehicle
  bool _manual = false; // true once the plate has to be typed (the scanner failed on every attempt)
  bool _scanning = false;
  bool _busy = false;
  String? _size; // 'motorcycle' or 'small' (car); nothing is chosen at first
  bool _dayParking = false;
  bool _paid = true;
  DateTime? _backdate;
  String? _err;

  @override
  void dispose() {
    _plate.dispose();
    _plateFocus.dispose();
    _owner.dispose();
    _phone.dispose();
    _amount.dispose();
    super.dispose();
  }

  /// Reads the number plate from what the scanner found. A plate can be ANY format and ANY length (letters, digits or a
  /// mix), so nothing about its pattern is assumed: the plate is the text that stands out most in the photo (the largest
  /// characters, preferring a mix of letters and digits). Lines of the same size that sit right above, below or beside it
  /// belong to the same plate (two-line and motorcycle plates) and are joined in reading order.
  String? _findPlate(RecognizedText r) {
    final pieces = <_Piece>[];
    for (final b in r.blocks) {
      for (final l in b.lines) {
        final t = normPlate(l.text);
        if (t.isNotEmpty) pieces.add(_Piece(t, l.boundingBox));
      }
    }
    String cap(String t) => t.length > 30 ? t.substring(0, 30) : t;
    if (pieces.isEmpty) {
      final t = normPlate(r.text);
      return t.isEmpty ? null : cap(t);
    }
    double score(_Piece p) {
      final mixed = RegExp(r'[A-Z]').hasMatch(p.text) && RegExp(r'[0-9]').hasMatch(p.text);
      return p.rect.height * (mixed ? 1.6 : 1.0) * (p.text.length >= 3 ? 1.0 : 0.5);
    }

    var anchor = pieces.first;
    for (final p in pieces) {
      if (score(p) > score(anchor)) anchor = p;
    }
    final h = anchor.rect.height;
    final group = <_Piece>[anchor];
    for (final p in pieces) {
      if (identical(p, anchor) || h <= 0) continue;
      final ph = p.rect.height;
      if (ph < h * 0.6 || ph > h * 1.6) continue; // other text on the car is not part of the plate
      final vGap = p.rect.top >= anchor.rect.bottom ? p.rect.top - anchor.rect.bottom : (anchor.rect.top >= p.rect.bottom ? anchor.rect.top - p.rect.bottom : 0.0);
      final hOverlap = (p.rect.right < anchor.rect.right ? p.rect.right : anchor.rect.right) - (p.rect.left > anchor.rect.left ? p.rect.left : anchor.rect.left);
      final minW = p.rect.width < anchor.rect.width ? p.rect.width : anchor.rect.width;
      final stacked = vGap <= h && hOverlap > minW * 0.3; // a second line of the same plate
      final hGap = p.rect.left >= anchor.rect.right ? p.rect.left - anchor.rect.right : (anchor.rect.left >= p.rect.right ? anchor.rect.left - p.rect.right : 0.0);
      final sameRow = vGap == 0 && hGap <= h * 1.5; // the plate split into two parts on one row
      if (stacked || sameRow) group.add(p);
    }
    group.sort((a, b) {
      final dy = (a.rect.center.dy - b.rect.center.dy).abs();
      return dy < h * 0.5 ? a.rect.left.compareTo(b.rect.left) : a.rect.top.compareTo(b.rect.top);
    });
    return cap(group.map((p) => p.text).join());
  }

  Future<void> _takePhoto() async {
    if (_size == null) {
      setState(() => _err = 'Choose Motorcycle or Car first.');
      return;
    }
    setState(() => _err = null);
    XFile? x;
    try {
      x = await _picker.pickImage(source: ImageSource.camera, imageQuality: 55, maxWidth: 1000);
    } catch (e) {
      setState(() => _err = 'Could not open the camera. Allow camera access for ParkFame in the phone settings.');
      return;
    }
    if (x == null) return;
    final bytes = await x.readAsBytes();
    if (bytes.length > 650000) {
      setState(() => _err = 'The photo is too large. Move a little further away and try again.');
      return;
    }
    setState(() {
      _photo = bytes;
      _detected = null;
      _manual = false;
      _scanning = true;
      _scans += 1;
      _plate.clear();
    });
    final recognizer = TextRecognizer(script: TextRecognitionScript.latin);
    try {
      final result = await recognizer.processImage(InputImage.fromFilePath(x.path));
      final found = _findPlate(result);
      if (!mounted) return;
      setState(() {
        _detected = found;
        if (found != null) _plate.text = found;
      });
    } catch (_) {
      // the scanner failed on this photo: it counts as a failed scan
    } finally {
      await recognizer.close();
      if (mounted) {
        setState(() {
          _scanning = false;
          // scanned a second time: the plate is always entered manually, because plates can be faded, old or misread
          // (what the scanner read stays in the field so the attendant only has to correct it)
          if (_scans >= _maxScans) _manual = true;
        });
        if (_manual) {
          // wait for the field to become editable, then open the keyboard on it with the text selected
          _plate.selection = TextSelection(baseOffset: 0, extentOffset: _plate.text.length);
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _plateFocus.requestFocus();
          });
        }
      }
    }
  }

  Future<void> _pickBackdate() async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, initialDate: now, firstDate: now.subtract(const Duration(days: 400)), lastDate: now);
    if (d == null || !mounted) return;
    final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(now));
    if (t == null) return;
    var when = DateTime(d.year, d.month, d.day, t.hour, t.minute);
    if (when.isAfter(now)) when = now;
    setState(() => _backdate = when);
  }

  void _reset() {
    setState(() {
      _photo = null;
      _detected = null;
      _scans = 0;
      _manual = false;
      _plate.clear();
      _owner.clear();
      _phone.clear();
      _amount.clear();
      _size = null;
      _dayParking = false;
      _paid = true;
      _backdate = null;
      _err = null;
    });
  }

  Future<void> _submit() async {
    final st = context.read<AppState>();
    final plate = normPlate(_plate.text);
    if (_size == null) {
      setState(() => _err = 'Choose Motorcycle or Car first.');
      return;
    }
    if (_photo == null) {
      setState(() => _err = 'Scan the number plate first.');
      return;
    }
    if (plate.isEmpty) {
      setState(() => _err = _manual ? 'Type the number plate.' : 'The plate has not been read yet. Scan it again.');
      return;
    }
    // paying days upfront (only for an ordinary day, not for monthly cars, day parking or a back-dated entry)
    num? received;
    final fee = st.lot == null ? 0 : st.firstFee(_size!, _dayParking ? 'day' : 'standard', plate);
    if (_paid && !_dayParking && _backdate == null && !st.isMonthlyPlate(plate) && _amount.text.trim().isNotEmpty) {
      final typed = int.tryParse(_amount.text.replaceAll(RegExp(r'[^0-9]'), ''));
      if (typed == null || typed < fee) {
        setState(() => _err = 'The amount must be at least one day: ${money(fee)}.');
        return;
      }
      if (fee > 0 && typed ~/ fee > _maxUpfrontDays) {
        setState(() => _err = 'At most $_maxUpfrontDays days can be paid upfront.');
        return;
      }
      received = typed;
    }
    final scanned = !_manual && _detected != null && plate == _detected;
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      final sent = await st.submitCheckIn(
        plate: plate,
        size: _size!,
        ownerName: _owner.text.trim(),
        ownerPhone: _phone.text.trim(),
        photo: _photo!,
        plateSource: scanned ? 'scan' : 'manual',
        detectedPlate: _detected,
        entryAt: _backdate,
        parkingType: _dayParking ? 'day' : 'standard',
        paid: _paid,
        paidAmount: received,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(sent ? '$plate checked in' : '$plate saved on this phone and will be sent when there is a signal')));
      _reset();
    } catch (e) {
      if (mounted) setState(() => _err = e.toString());
    }
    if (mounted) setState(() => _busy = false);
  }

  Widget _typeCard(String value, String label, IconData icon) {
    final on = _size == value;
    return Expanded(
      child: GestureDetector(
        onTap: _busy ? null : () => setState(() {
              _size = value;
              _err = null;
            }),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(vertical: 20),
          decoration: BoxDecoration(
            color: on ? Brand.accent.withValues(alpha: .12) : Brand.surface,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: on ? Brand.accent : Brand.line, width: on ? 1.8 : 1.0),
          ),
          child: Column(children: [
            Icon(icon, size: 36, color: on ? Brand.accent : Brand.muted),
            const SizedBox(height: 8),
            Text(label, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: on ? Brand.accent : Brand.text)),
          ]),
        ),
      ),
    );
  }

  static String _daysWords(int d) => d == 1 ? 'Today' : d == 2 ? 'Today and tomorrow' : d == 3 ? 'Today, tomorrow and the day after' : '$d days';

  /// "Paying upfront": type the amount received (or tap 1, 2 or 3 days) and see how many days it covers.
  List<Widget> _upfrontBlock(num fee) {
    final typed = int.tryParse(_amount.text.replaceAll(RegExp(r'[^0-9]'), ''));
    final received = (typed ?? fee).toInt();
    final days = received ~/ fee;
    final extra = received - days * fee;
    final tooLow = _amount.text.trim().isNotEmpty && received < fee;
    final tooMany = days > _maxUpfrontDays;
    final extraNote = extra > 0 ? ' ${money(extra)} extra stays as credit toward the next day.' : '';
    return [
      const SizedBox(height: 4),
      TextField(
        controller: _amount,
        enabled: !_busy,
        keyboardType: TextInputType.number,
        onChanged: (_) => setState(() => _err = null),
        decoration: InputDecoration(
          hintText: 'Amount received (blank = ${money(fee)}, 1 day)',
          prefixIcon: const Icon(Icons.payments_outlined),
        ),
      ),
      const SizedBox(height: 8),
      Wrap(spacing: 8, runSpacing: 4, children: [
        for (final n in const [1, 2, 3])
          ChoiceChip(
            label: Text('$n day${n == 1 ? '' : 's'}'),
            selected: _amount.text.trim().isNotEmpty && typed == fee * n,
            onSelected: _busy ? null : (_) => setState(() {
                  _amount.text = '${(fee * n).toInt()}';
                  _err = null;
                }),
          ),
      ]),
      const SizedBox(height: 8),
      if (tooLow || tooMany)
        Text(tooLow ? 'At least one day: ${money(fee)}.' : 'At most $_maxUpfrontDays days can be paid upfront.', style: const TextStyle(color: Brand.danger, fontSize: 12, fontWeight: FontWeight.w700))
      else ...[
        Text(
          days == 1 ? 'Paying 1 day (${_daysWords(1)}).' : 'Paying $days days upfront: ${_daysWords(days)}.',
          style: const TextStyle(color: Brand.accent, fontWeight: FontWeight.w800),
        ),
        Text(
          "Covers until ${fmtDateTime(DateTime.now().add(Duration(hours: 18 * days)))}. The ${money(received)} counts in today's cash.$extraNote",
          style: const TextStyle(color: Brand.muted, fontSize: 12),
        ),
      ],
      const SizedBox(height: 10),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final plate = normPlate(_plate.text);
    final locked = _detected != null && !_manual; // a scanned plate cannot be edited
    final monthly = plate.isNotEmpty && s.isMonthlyPlate(plate);
    final fee = s.lot == null ? 0 : s.firstFee(_size ?? 'small', _dayParking ? 'day' : 'standard', plate);
    final chosen = _size != null;
    final plateOk = _photo != null && plate.isNotEmpty;

    return SafeArea(
      child: ListView(padding: const EdgeInsets.all(16), children: [
        const PfHeader('Check in', subtitle: 'Choose the vehicle, scan the number plate, then add the owner if you want to.'),

        // ---- 1. vehicle -------------------------------------------------------------------------------------------
        PfStep(1, 'Vehicle', done: chosen),
        const SizedBox(height: 10),
        Row(children: [
          _typeCard('motorcycle', 'Motorcycle', Icons.two_wheeler_rounded),
          const SizedBox(width: 10),
          _typeCard('small', 'Car', Icons.directions_car_rounded),
        ]),
        const SizedBox(height: 22),

        // ---- 2. number plate --------------------------------------------------------------------------------------
        AnimatedOpacity(
          duration: const Duration(milliseconds: 200),
          opacity: chosen ? 1 : .4,
          child: IgnorePointer(
            ignoring: !chosen,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              PfStep(2, 'Number plate', hint: chosen ? null : 'Choose the vehicle first', done: plateOk),
              const SizedBox(height: 10),
              GestureDetector(
                onTap: _busy || _scanning ? null : _takePhoto,
                child: Container(
                  height: 190,
                  decoration: BoxDecoration(color: Brand.surface, borderRadius: BorderRadius.circular(18), border: Border.all(color: Brand.line)),
                  clipBehavior: Clip.antiAlias,
                  child: _photo == null
                      ? const Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Icon(Icons.document_scanner_rounded, size: 44, color: Brand.accent),
                          SizedBox(height: 10),
                          Text('Tap to scan the number plate', style: TextStyle(color: Brand.muted)),
                        ])
                      : Stack(fit: StackFit.expand, children: [
                          Image.memory(_photo!, fit: BoxFit.cover),
                          if (_scanning)
                            Container(
                              color: Colors.black54,
                              child: const Center(
                                child: Column(mainAxisSize: MainAxisSize.min, children: [
                                  CircularProgressIndicator(),
                                  SizedBox(height: 12),
                                  Text('Reading the plate...', style: TextStyle(fontWeight: FontWeight.w700)),
                                ]),
                              ),
                            ),
                        ]),
                ),
              ),
              if (_photo != null && !_scanning)
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(onPressed: _busy ? null : _takePhoto, icon: const Icon(Icons.refresh_rounded), label: const Text('Scan again')),
                ),
              const SizedBox(height: 8),
              TextField(
                controller: _plate,
                focusNode: _plateFocus,
                readOnly: !_manual, // only a manual entry can be typed; a scanned plate is locked
                textCapitalization: TextCapitalization.characters,
                onChanged: (_) => setState(() {}),
                style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, letterSpacing: 1.5),
                decoration: InputDecoration(
                  hintText: _photo == null ? 'Number plate' : (_scanning ? 'Reading the plate...' : (_manual ? 'Type the number plate' : 'Number plate')),
                  prefixIcon: Icon(_manual ? Icons.edit_rounded : (locked ? Icons.lock_outline_rounded : Icons.pin_rounded)),
                ),
              ),
              if (_photo != null && !_scanning) ...[
                const SizedBox(height: 8),
                if (locked)
                  const Text('Plate read by the scanner. It cannot be edited.', style: TextStyle(color: Brand.ok, fontSize: 12))
                else if (_manual)
                  Text(
                    _detected == null
                        ? 'The plate could not be read after scanning twice. Type it manually. It will be flagged for the admin.'
                        : 'Scanned twice. Check the plate against the photo and correct it if it is wrong. It will be flagged as a manual entry.',
                    style: const TextStyle(color: Brand.warn, fontSize: 12),
                  )
                else
                  const Text('The plate was not read clearly. Scan it again.', style: TextStyle(color: Brand.warn, fontSize: 12)),
              ],
              if (monthly) ...[
                const SizedBox(height: 8),
                const Text('Monthly vehicle: billed once a month (UGX 2,000 a day). Nothing to pay now.', style: TextStyle(color: Brand.ok, fontWeight: FontWeight.w700)),
              ],
              const SizedBox(height: 22),

              // ---- 3. owner (optional) ----------------------------------------------------------------------------
              const PfStep(3, 'Owner', hint: 'Name or phone, both optional'),
              const SizedBox(height: 10),
              TextField(controller: _owner, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(hintText: 'Owner name (optional)', prefixIcon: Icon(Icons.person_outline_rounded))),
              const SizedBox(height: 10),
              TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(hintText: 'Owner phone (optional)', prefixIcon: Icon(Icons.phone_outlined))),
              const SizedBox(height: 16),

              // ---- payment ----------------------------------------------------------------------------------------
              PfCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                child: Column(children: [
                  if (!monthly) ...[
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _paid,
                    onChanged: (v) => setState(() => _paid = v),
                    title: Text('Customer paid ${money(fee)} now', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(_dayParking ? 'Day parking: flat fee.' : 'Counting starts now. 1 day = 18 hours. Switch off if they have not paid yet.', style: const TextStyle(fontSize: 12)),
                  ),
                  if (_paid && !_dayParking && _backdate == null && fee > 0) ..._upfrontBlock(fee),
                  const Divider(height: 1),
                  ],
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _dayParking,
                    onChanged: (v) => setState(() => _dayParking = v),
                    title: const Text('Day parking', style: TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: const Text('Flat UGX 1,000 instead of the 18-hour day.', style: TextStyle(fontSize: 12)),
                  ),
                  if (s.isAdmin) ...[
                    const Divider(height: 1),
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.history_toggle_off_rounded, color: Brand.accent),
                      title: Text(_backdate == null ? 'Back-date the entry' : 'Entered ${fmtDateTime(_backdate!)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: const Text('For a vehicle that was parked before the app was in use.', style: TextStyle(fontSize: 12)),
                      trailing: _backdate == null ? null : IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => setState(() => _backdate = null)),
                      onTap: _pickBackdate,
                    ),
                  ],
                ]),
              ),
            ]),
          ),
        ),
        if (_err != null) ...[
          const SizedBox(height: 12),
          Text(_err!, style: const TextStyle(color: Brand.danger)),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy || _scanning ? null : _submit,
          child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : const Text('Check in vehicle'),
        ),
        const SizedBox(height: 24),
      ]),
    );
  }
}

/// One line of text found by the scanner: its letters/digits and where it sits in the photo.
class _Piece {
  final String text;
  final Rect rect;
  const _Piece(this.text, this.rect);
}
