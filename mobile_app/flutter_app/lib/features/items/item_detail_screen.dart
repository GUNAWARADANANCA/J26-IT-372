import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/app_state.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../core/models.dart';
import '../../l10n/l10n.dart';
import '../../theme/gov_theme.dart';
import '../../widgets/gov_widgets.dart';
import '../../widgets/status_progress.dart';
import '../../widgets/timeline.dart';
import '../intake/receipt_screen.dart';
import '../scan/scan_flow.dart';

/// Staff view of one registered item: journey, addresses, every scan event
/// with its decision, the office that recorded it, and the sender messages.
class ItemDetailScreen extends StatefulWidget {
  const ItemDetailScreen({super.key, required this.trackingId});

  final String trackingId;

  @override
  State<ItemDetailScreen> createState() => _ItemDetailScreenState();
}

class _ItemDetailScreenState extends State<ItemDetailScreen> {
  late final AppState _state = context.read<AppState>();
  Map<String, dynamic>? _item;
  Map<String, dynamic>? _journey; // office-level view (/api/handling/lookup)
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await _state.api.get('/api/items/${Uri.encodeComponent(widget.trackingId)}');
      if (mounted) {
        setState(() {
          _item = Map<String, dynamic>.from(res as Map);
          _error = null;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e);
    }
    try {
      final view = await _state.api.get('/api/handling/lookup/${Uri.encodeComponent(widget.trackingId)}');
      if (mounted) setState(() => _journey = Map<String, dynamic>.from(view as Map));
    } catch (_) {
      // the journey is extra information; the letter page still works without it
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final t = Theme.of(context).textTheme;
    final locale = Localizations.localeOf(context).toLanguageTag();
    final user = _state.user!;
    final item = _item;

    return Scaffold(
      appBar: GovAppBar(title: l.itemDetails),
      body: item == null
          ? (_error == null ? const LoadingView() : PageBody(children: [ErrorState(error: _error!, onRetry: _load)]))
          : PageBody(onRefresh: _load, children: [
              SectionCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        IconBadge(statusIcon(item['status'] as String?), hue: statusHue(item['status'] as String?), size: 52),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              MonoText('${item['tracking_id']}', size: 17, color: GovColors.navy900),
                              const SizedBox(height: 4),
                              StatusPill(item['status'] as String?),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: l.copyId,
                          icon: const Icon(Icons.copy_rounded),
                          onPressed: () {
                            Clipboard.setData(ClipboardData(text: '${item['tracking_id']}'));
                            showMessage(context, l.idCopied);
                          },
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    StatusProgress(status: '${item['status']}', direction: item['direction'] as String? ?? 'forward'),
                  ],
                ),
              ),
              if (_journey != null) _OfficeJourneyCard(view: _journey!, locale: locale),
              if (user.can(Roles.scanning) && (item['allowed_next'] as List? ?? const []).isNotEmpty)
                PrimaryButton(
                  label: l.recordAScan,
                  icon: Icons.qr_code_scanner,
                  onPressed: () async {
                    await recordFor(context, '${item['tracking_id']}');
                    _load();
                  },
                ),
              if (user.can(Roles.intake))
                SecondaryButton(
                  label: l.labelAndReceipt,
                  icon: Icons.receipt_long,
                  onPressed: () => Navigator.push(context,
                      MaterialPageRoute(builder: (_) => ReceiptScreen(trackingId: '${item['tracking_id']}'))),
                ),
              SectionCard(
                icon: Icons.info_outline_rounded,
                title: l.details,
                child: Column(
                  children: [
                    KeyValueRow(l.fromOffice, item['origin_office_id'] as String?),
                    KeyValueRow(l.destinationOffice, item['destination_office_id'] as String?),
                    KeyValueRow(l.acceptedOn, formatDateTime(item['accepted_at'], locale)),
                    KeyValueRow(l.acceptedBy, item['accepted_by'] as String?),
                    KeyValueRow(l.weight, formatGrams((item['weight'] as Map?)?['grams'])),
                    KeyValueRow(l.total, formatMoney((item['quote'] as Map?)?['total_lkr'])),
                    KeyValueRow(l.tariff, item['tariff_version'] as String?),
                    KeyValueRow(l.assignedPostman, item['assigned_postman'] as String?),
                  ],
                ),
              ),
              if (item['recipient'] != null) _PartyView(title: l.recipientTo, party: item['recipient'] as Map),
              if (item['sender'] != null) _PartyView(title: l.senderFrom, party: item['sender'] as Map),
              SectionCard(
                icon: Icons.timeline_rounded,
                hue: Hue.purple,
                title: l.history,
                child: Timeline(entries: [
                  for (final e in (item['events'] as List? ?? const []).cast<Map>()) _entry(l, e, locale),
                ]),
              ),
              if ((item['outbox'] as List? ?? const []).isNotEmpty)
                SectionCard(
                  title: l.taskMessages,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (final o in (item['outbox'] as List).cast<Map>())
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 6),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                    '${statusLabel(l, o['status_code'] as String?)} · ${channelLabel(l, o['channel'] as String?)} · ${languageName('${o['language']}')}',
                                    style: t.bodyMedium),
                              ),
                              StatusTag(outboxLabel(l, o['status'] as String?), tone: outboxTone(o['status'] as String?)),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
            ]),
    );
  }

  TimelineEntry _entry(AppLocalizations l, Map e, String locale) {
    final a = e['assessment'] as Map?;
    final office = '${e['office_name'] ?? ((a?['reference'] as Map?)?['label']) ?? e['worker_office_id'] ?? ''}';
    final reasons = [for (final r in (e['decision_reasons'] as List? ?? const []).cast<Map>()) '${r['message']}'];
    final ack = e['acknowledgement'] as Map?;
    return TimelineEntry(
      title: statusLabel(l, e['requested_status'] as String?),
      time: formatDateTime(e['captured_at'], locale),
      tone: decisionTone(e['decision'] as String?),
      lines: [
        l.byWorker('${e['worker']}', roleLabel(l, '${e['worker_role']}')),
        if (office.isNotEmpty) l.recordedAtOffice(office),
        if (e['handling_ref'] != null) '${l.handlingRef}: ${e['handling_ref']}',
        if (e['offline'] == true) l.savedOffline(((e['sync_delay_s'] as num?) ?? 0).round()),
        if ('${e['reason'] ?? ''}'.isNotEmpty) '${l.reason}: ${e['reason']}',
        if (ack != null) l.ackLine(ackTypeLabel(l, ack['type'] as String?), '${ack['recipient_name'] ?? ack['reference'] ?? ''}'),
        ...reasons,
        if (e['review'] is Map && (e['review'] as Map)['reason'] != null)
          l.reviewNote('${(e['review'] as Map)['by']}', '${(e['review'] as Map)['reason']}'),
      ],
      tags: [
        StatusTag(decisionLabel(l, e['decision'] as String?), tone: decisionTone(e['decision'] as String?)),
        if (a?['method'] == 'office' && a?['result'] == 'mismatch') StatusTag(officeCheckLabel(l, a), tone: officeCheckTone(a)),
        if (e['flagged'] == true) StatusTag(l.flagged, tone: Tone.warning),
        if (e['late'] == true) StatusTag(l.historyOnly, tone: Tone.neutral),
      ],
    );
  }
}

/// Office by office: where the letter was received and when it left, where it is now and where it goes next.
class _OfficeJourneyCard extends StatelessWidget {
  const _OfficeJourneyCard({required this.view, required this.locale});

  final Map<String, dynamic> view;
  final String locale;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final custody = (view['custody'] as Map?) ?? const {};
    final visits = [
      for (final v in (view['visits'] as List? ?? const []).cast<Map>())
        if (const ['ACTIVE', 'DISPATCHED', 'CLOSED'].contains(v['status'])) v
    ];
    final rows = <Widget>[];
    for (final v in visits) {
      final here = v['status'] == 'ACTIVE' && custody['state'] == 'at_office';
      rows.add(_JourneyRow(
        icon: here ? Icons.location_city_rounded : Icons.check_circle_rounded,
        hue: here ? Hue.blue : Hue.green,
        title: '${v['office_name'] ?? ''}',
        lines: [
          if (v['received_at'] != null) l.receivedAtTime(formatDateTime(v['received_at'], locale)),
          if (v['dispatched_at'] != null) l.leftAtTime(formatDateTime(v['dispatched_at'], locale)),
          if (here) l.hereNow,
          '${v['_id']}',
        ],
      ));
    }
    if (custody['state'] == 'in_transit' && custody['to_office'] != null) {
      rows.add(_JourneyRow(icon: Icons.local_shipping_rounded, hue: Hue.orange,
          title: l.onTheWayTo('${(custody['to_office'] as Map)['name']}'), lines: const []));
    } else if (view['next_office'] != null && view['next_office_provisional'] != true && custody['state'] == 'at_office') {
      rows.add(_JourneyRow(icon: Icons.arrow_downward_rounded, hue: Hue.slate,
          title: l.nextOfficeLine('${(view['next_office'] as Map)['name']}'), lines: const []));
    }
    if (rows.isEmpty) return const SizedBox.shrink();
    return SectionCard(
      icon: Icons.alt_route_rounded,
      hue: Hue.teal,
      title: l.journeyTitle,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: rows),
    );
  }
}

class _JourneyRow extends StatelessWidget {
  const _JourneyRow({required this.icon, required this.hue, required this.title, required this.lines});

  final IconData icon;
  final Hue hue;
  final String title;
  final List<String> lines;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        IconBadge(icon, hue: hue, size: 36),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: t.titleSmall),
            for (final line in lines) Text(line, style: t.bodySmall),
          ]),
        ),
      ]),
    );
  }
}

class _PartyView extends StatelessWidget {
  const _PartyView({required this.title, required this.party});

  final String title;
  final Map party;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final lines = [
      party['name'],
      [party['house_number'], party['street']].where((x) => x != null && '$x'.isNotEmpty).join(', '),
      party['locality'],
      [party['city'], party['postcode']].where((x) => x != null && '$x'.isNotEmpty).join(' '),
      party['region'],
    ].where((x) => x != null && '$x'.trim().isNotEmpty).join('\n');
    return SectionCard(title: title, child: Text(lines.isEmpty ? '—' : lines, style: t.bodyLarge));
  }
}
