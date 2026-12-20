// Receive & dispatch at a post office: scan the same label at every office.
//
// Receive  - the letter arrived at your office (it gets this office's handling reference).
// Dispatch - choose the next office (the suggestion is one tap) and record that the letter left.
// Tracking is at post-office level: the office comes from the signed-in account, no location is used.
// Both need the server; repeating a request after a network error never records the step twice.
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../../core/app_state.dart';
import '../../core/labels.dart';
import '../../core/tracking_id.dart';
import '../../l10n/l10n.dart';
import '../../theme/gov_theme.dart';
import '../../widgets/gov_widgets.dart';
import '../scan/scanner_screen.dart';

enum _Mode { receive, dispatch }

class OfficeHandlingScreen extends StatefulWidget {
  const OfficeHandlingScreen({super.key});

  @override
  State<OfficeHandlingScreen> createState() => _OfficeHandlingScreenState();
}

class _OfficeHandlingScreenState extends State<OfficeHandlingScreen> {
  _Mode _mode = _Mode.receive;
  bool _busy = false;
  Object? _error;
  Map<String, dynamic>? _view;          // the letter being dispatched (read-only lookup)
  List<Map<String, dynamic>> _suggestions = const [];
  Map<String, dynamic>? _done;           // last result to show
  String? _pendingEventId;              // reused if the same request is retried
  String? _pendingKey;

  AppState get _state => context.read<AppState>();

  String _eventIdFor(String key) {
    if (_pendingKey != key || _pendingEventId == null) {
      _pendingKey = key;
      _pendingEventId = const Uuid().v4();
    }
    return _pendingEventId!;
  }

  Future<void> _run(Future<void> Function() fn) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await fn();
    } catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _scan() async {
    final l = context.l10n;
    final code = await Navigator.push<ScannedCode>(context, MaterialPageRoute(
        builder: (_) => ScannerScreen(title: _mode == _Mode.receive ? l.modeReceive : l.modeDispatch)));
    if (code == null || !mounted) return;
    setState(() {
      _done = null;
      _view = null;
      _suggestions = const [];
    });
    if (_mode == _Mode.receive) return _receive(code.trackingId);
    await _run(() async {
      final view = Map<String, dynamic>.from(await _state.api.get('/api/handling/lookup/${code.trackingId}') as Map);
      List<Map<String, dynamic>> suggestions = const [];
      final me = (view['for_your_office'] as Map?) ?? const {};
      final finalOffice = _finalOffice(view);
      if (me['can_dispatch'] == true && finalOffice != null) {
        final planned = view['next_office'] != null && view['next_office_provisional'] != true
            ? '${(view['next_office'] as Map)['office_id']}'
            : '';
        final s = await _state.api.get('/api/postal/next-office', query: {
          'from_office_id': _state.user!.officeId,
          'final_office_id': '${finalOffice['office_id']}',
          'planned_next_office_id': planned,
        }) as Map;
        suggestions = [for (final x in (s['suggestions'] as List? ?? const [])) Map<String, dynamic>.from(x as Map)];
      }
      if (mounted) {
        setState(() {
          _view = view;
          _suggestions = suggestions;
        });
      }
    });
  }

  Map? _finalOffice(Map view) =>
      (view['direction'] == 'return' ? view['return_office'] : view['final_delivery_office']) as Map?;

  Future<void> _receive(String trackingId) => _run(() async {
        final r = await _state.api.post('/api/handling/receive',
            body: {'event_id': _eventIdFor('receive:$trackingId'), 'tracking_id': trackingId, 'device_id': _state.deviceId});
        _pendingEventId = null;
        if (mounted) setState(() => _done = Map<String, dynamic>.from(r as Map));
      });

  Future<void> _dispatch(Map<String, dynamic> office) => _run(() async {
        final tid = '${_view!['tracking_id']}';
        final r = await _state.api.post('/api/handling/dispatch', body: {
          'event_id': _eventIdFor('dispatch:$tid'),
          'tracking_id': tid,
          'to_office_id': office['office_id'],
          'device_id': _state.deviceId,
        });
        _pendingEventId = null;
        if (mounted) {
          setState(() {
            _done = Map<String, dynamic>.from(r as Map);
            _view = null;
            _suggestions = const [];
          });
        }
      });

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final user = context.watch<AppState>().user!;
    return Scaffold(
      appBar: GovAppBar(title: l.taskHandling),
      body: PageBody(children: [
        GovNotice(tone: Tone.info, message: l.scanOfficeNotice(user.office)),
        Row(children: [
          Expanded(
            child: ChoiceTile(
              title: l.modeReceive,
              subtitle: l.receiveHint,
              icon: Icons.move_to_inbox_rounded,
              hue: Hue.green,
              selected: _mode == _Mode.receive,
              onTap: _busy ? null : () => setState(() => _mode = _Mode.receive),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: ChoiceTile(
              title: l.modeDispatch,
              subtitle: l.dispatchHint,
              icon: Icons.local_shipping_rounded,
              hue: Hue.blue,
              selected: _mode == _Mode.dispatch,
              onTap: _busy ? null : () => setState(() => _mode = _Mode.dispatch),
            ),
          ),
        ]),
        PrimaryButton(label: l.handlingScan, icon: Icons.qr_code_scanner_rounded, busy: _busy, onPressed: _busy ? null : _scan),
        if (_error != null) GovNotice(tone: Tone.error, message: describeError(context, _error!)),
        if (_done != null) _ResultCard(result: _done!),
        if (_view != null) _DispatchCard(
          view: _view!,
          suggestions: _suggestions,
          busy: _busy,
          onSend: _dispatch,
          onHandOver: () => _receive('${_view!['tracking_id']}'),
        ),
        Text(l.needsNetwork, style: Theme.of(context).textTheme.bodySmall, textAlign: TextAlign.center),
      ]),
    );
  }
}

class _ResultCard extends StatelessWidget {
  const _ResultCard({required this.result});

  final Map<String, dynamic> result;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final view = (result['item'] as Map?) ?? const {};
    final decision = '${result['decision']}';
    final title = switch (decision) {
      'received' => l.receivedHere,
      'dispatched' => l.dispatchedTo('${(result['to_office'] as Map?)?['name'] ?? ''}'),
      'already_received' => l.alreadyHere,
      'duplicate' => l.outcomeDuplicateTitle,
      _ => decisionLabel(l, decision),
    };
    final exceptions = [for (final e in (result['exceptions'] as List? ?? const [])) '$e'];
    return SectionCard(
      icon: decision == 'dispatched' ? Icons.local_shipping_rounded : Icons.check_circle_rounded,
      hue: exceptions.isEmpty ? Hue.green : Hue.orange,
      title: title,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        MonoText('${view['tracking_id'] ?? ''}', size: 16, color: GovColors.navy900),
        const SizedBox(height: 6),
        if (result['handling_ref'] != null) KeyValueRow(l.handlingRef, '${result['handling_ref']}', mono: true),
        _NextLine(view: view),
        for (final e in exceptions) Padding(
          padding: const EdgeInsets.only(top: 6),
          child: StatusTag(e.replaceAll('_', ' ').toLowerCase(), tone: Tone.warning),
        ),
      ]),
    );
  }
}

/// One plain sentence about what happens next to the letter.
class _NextLine extends StatelessWidget {
  const _NextLine({required this.view});

  final Map view;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final custody = (view['custody'] as Map?) ?? const {};
    final String? text;
    if (view['no_transfer_required'] == true) {
      text = l.deliverFromHere;
    } else if (custody['state'] == 'in_transit' && custody['to_office'] != null) {
      text = l.onTheWayTo('${(custody['to_office'] as Map)['name']}');
    } else if (view['next_office'] != null && view['next_office_provisional'] != true) {
      text = l.nextOfficeLine('${(view['next_office'] as Map)['name']}');
    } else {
      text = null;
    }
    if (text == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Text(text, style: Theme.of(context).textTheme.titleSmall),
    );
  }
}

class _DispatchCard extends StatelessWidget {
  const _DispatchCard({
    required this.view,
    required this.suggestions,
    required this.busy,
    required this.onSend,
    required this.onHandOver,
  });

  final Map<String, dynamic> view;
  final List<Map<String, dynamic>> suggestions;
  final bool busy;
  final void Function(Map<String, dynamic> office) onSend;
  final VoidCallback onHandOver;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final me = (view['for_your_office'] as Map?) ?? const {};
    final status = '${view['status']}';
    final finalOffice =
        (view['direction'] == 'return' ? view['return_office'] : view['final_delivery_office']) as Map?;
    final header = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      MonoText('${view['tracking_id']}', size: 16, color: GovColors.navy900),
      if (finalOffice != null) KeyValueRow(l.destinationOffice, '${finalOffice['name']}'),
    ]);
    Widget body;
    if (me['is_final_office'] == true || view['no_transfer_required'] == true) {
      final canHandOver = me['can_receive'] == true && const ['accepted', 'dispatched', 'in_transit'].contains(status);
      body = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GovNotice(tone: Tone.success, message: l.deliverFromHere),
        if (canHandOver) PrimaryButton(label: l.handOver, icon: Icons.check_rounded, busy: busy, onPressed: busy ? null : onHandOver),
      ]);
    } else if (me['can_dispatch'] != true) {
      body = GovNotice(tone: Tone.warning, message: l.notHeldHere);
    } else {
      final first = suggestions.isEmpty ? null : suggestions.first;
      body = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (first != null) ...[
          Text(l.suggestedNext, style: Theme.of(context).textTheme.labelLarge),
          const SizedBox(height: 6),
          Text('${first['name']}', style: Theme.of(context).textTheme.titleLarge),
          if (first['is_final_office'] == true) Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Align(alignment: Alignment.centerLeft, child: StatusTag(l.directToDelivery, tone: Tone.success)),
          ),
          if ((first['reason'] ?? '').toString().isNotEmpty)
            Padding(padding: const EdgeInsets.only(top: 4), child: Text('${first['reason']}', style: Theme.of(context).textTheme.bodySmall)),
          const SizedBox(height: 10),
          PrimaryButton(label: l.sendHere, icon: Icons.local_shipping_rounded, busy: busy, onPressed: busy ? null : () => onSend(first)),
        ],
        for (final s in suggestions.skip(1))
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: SecondaryButton(
              label: s['is_final_office'] == true ? '${s['name']} (${l.directToDelivery})' : '${s['name']}',
              onPressed: busy ? null : () => onSend(s),
            ),
          ),
      ]);
    }
    return SectionCard(
      icon: Icons.local_shipping_outlined,
      hue: Hue.blue,
      title: l.modeDispatch,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [header, const SizedBox(height: 10), body]),
    );
  }
}
