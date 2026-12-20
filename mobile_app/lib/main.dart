import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:flutter/material.dart';

import 'charts.dart';
import 'demo.dart';
import 'house_painter.dart';
import 'lighting.dart';

const ink = Color(0xFF18332E);
const muted = Color(0xFF71817A);
const canvas = Color(0xFFF3F5F1);
const accent = Color(0xFFC98236);
const green = Color(0xFF2F8B68);
const apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'https://10.0.2.2:8443',
);

void main() => runApp(const SmartHomeApp());

class SmartHomeApp extends StatelessWidget {
  const SmartHomeApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'Maison',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          useMaterial3: true,
          scaffoldBackgroundColor: canvas,
          colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF315F50)),
          fontFamily: 'Roboto',
        ),
        home: const LoginPage(),
      );
}

class SmartHomeApi {
  SmartHomeApi({required this.baseUrl});

  final String baseUrl;
  final _client = http.Client();
  String? token;

  Future<Map<String, dynamic>> _request(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
  }) async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = <String, String>{'Content-Type': 'application/json'};
    if (token != null) headers['Authorization'] = 'Bearer $token';
    late http.Response response;
    try {
      switch (method) {
        case 'POST':
          response = await _client.post(
            uri,
            headers: headers,
            body: jsonEncode(body),
          );
          break;
        case 'PUT':
          response = await _client.put(
            uri,
            headers: headers,
            body: jsonEncode(body),
          );
          break;
        case 'PATCH':
          response = await _client.patch(
            uri,
            headers: headers,
            body: jsonEncode(body),
          );
          break;
        default:
          response = await _client.get(uri, headers: headers);
      }
    } on http.ClientException catch (error) {
      throw Exception('API injoignable : ${error.message}');
    }
    final decoded = response.body.isEmpty
        ? <String, dynamic>{}
        : jsonDecode(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final detail = decoded is Map ? decoded['detail'] : null;
      throw Exception(detail?.toString() ?? 'Erreur ${response.statusCode}');
    }
    return decoded is Map<String, dynamic> ? decoded : {'data': decoded};
  }

  Future<Map<String, dynamic>> login(String username, String password) =>
      _request('/api/auth/login', method: 'POST', body: {
        'username': username,
        'password': password,
      });

  Future<Map<String, dynamic>> latest() =>
      _request('/api/measurements/latest');

  Future<Map<String, dynamic>> predictions() =>
      _request('/api/predictions?limit=1');

  Future<Map<String, dynamic>> models() =>
      _request('/api/predictions/models');

  Future<Map<String, dynamic>> history({
    required String sensor,
    required DateTime start,
    required DateTime end,
  }) {
    final query = Uri(queryParameters: {
      'sensor': sensor,
      'start': start.toIso8601String(),
      'end': end.toIso8601String(),
    }).query;
    return _request('/api/measurements/history?$query');
  }

  Future<List<dynamic>> events() async {
    final result = await _request('/api/events?limit=30');
    return (result['data'] as List<dynamic>?) ?? [];
  }

  Future<List<dynamic>> cards() async {
    final result = await _request('/api/cards');
    return (result['data'] as List<dynamic>?) ?? [];
  }

  Future<void> chooseModel(String id) async {
    await _request('/api/predictions/models',
        method: 'PUT', body: {'model_id': id});
  }

  Future<Map<String, dynamic>> command(String actuator, String value) =>
      _request('/api/commands', method: 'POST', body: {
        'actuator': actuator,
        'value': value,
      });

  Future<Map<String, dynamic>> commandStatus(String id) =>
      _request('/api/commands/$id');

  Future<void> setCardActive(int id, bool active) async {
    await _request('/api/cards/$id', method: 'PATCH', body: {'active': active});
  }

  void close() => _client.close();
}

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _username = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;

  Future<void> _login() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final api = SmartHomeApi(baseUrl: apiBaseUrl);
    try {
      final result = await api.login(_username.text.trim(), _password.text);
      api.token = result['token'] as String;
      if (!mounted) {
        api.close();
        return;
      }
      Navigator.of(context).pushReplacement(MaterialPageRoute(
        builder: (_) => HomePage(
          api: api,
          role: result['role'] as String,
          username: _username.text.trim(),
          features: decodeFeatures(result['features']),
        ),
      ));
    } catch (error) {
      api.close();
      if (mounted) {
        setState(() => _error = error.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _enterDemo() {
    Navigator.of(context).pushReplacement(MaterialPageRoute(
      builder: (_) => HomePage(
        demo: true,
        demoHouse: DemoHouse(),
        role: 'resident',
        username: 'Alex',
      ),
    ));
  }

  @override
  void dispose() {
    _username.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 430),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const HouseMark(),
                    const SizedBox(height: 30),
                    Text('Votre maison,\nplus intelligente.',
                        style: Theme.of(context)
                            .textTheme
                            .headlineMedium
                            ?.copyWith(
                              color: ink,
                              fontWeight: FontWeight.w800,
                              height: 1.12,
                            )),
                    const SizedBox(height: 8),
                    const Text(
                      'Explorez la maquette, suivez les capteurs et commandez votre maison.',
                      style: TextStyle(color: muted, height: 1.45),
                    ),
                    const SizedBox(height: 26),
                    TextField(
                      controller: _username,
                      textInputAction: TextInputAction.next,
                      decoration: inputDecoration('Utilisateur', Icons.person_outline),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _password,
                      obscureText: true,
                      onSubmitted: (_) => _login(),
                      decoration: inputDecoration('Mot de passe', Icons.lock_outline),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(_error!, style: const TextStyle(color: Colors.red)),
                    ],
                    const SizedBox(height: 20),
                    SizedBox(
                      width: double.infinity,
                      height: 54,
                      child: FilledButton(
                        onPressed: _busy ? null : _login,
                        style: FilledButton.styleFrom(
                          backgroundColor: ink,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                        child: _busy
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Text('Se connecter'),
                      ),
                    ),
                    const SizedBox(height: 12),
                    const Row(children: [
                      Expanded(child: Divider()),
                      Padding(
                        padding: EdgeInsets.symmetric(horizontal: 10),
                        child: Text('ou', style: TextStyle(color: muted, fontSize: 12)),
                      ),
                      Expanded(child: Divider()),
                    ]),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      height: 50,
                      child: OutlinedButton.icon(
                        onPressed: _busy ? null : _enterDemo,
                        icon: const Icon(Icons.auto_awesome_outlined),
                        label: const Text('Explorer la démo simulée'),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xFF8B5B24),
                          side: const BorderSide(color: Color(0xFFEAD2A9)),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    const Text(
                      'Démo locale · mesures, commandes et énergie simulées. Aucune installation requise.',
                      style: TextStyle(color: muted, fontSize: 11, height: 1.4),
                    ),
                    const SizedBox(height: 14),
                    Text('API : $apiBaseUrl',
                        style: const TextStyle(fontSize: 11, color: muted)),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
}

InputDecoration inputDecoration(String label, IconData icon) => InputDecoration(
      labelText: label,
      prefixIcon: Icon(icon, size: 20),
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: BorderSide.none,
      ),
    );

class HouseMark extends StatelessWidget {
  const HouseMark({super.key});

  @override
  Widget build(BuildContext context) => Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: ink,
              borderRadius: BorderRadius.circular(14),
            ),
            child: const Icon(Icons.home_rounded, color: Colors.white),
          ),
          const SizedBox(width: 11),
          const Text(
            'NESTORA',
            style: TextStyle(
              fontSize: 13,
              letterSpacing: 2,
              color: ink,
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      );
}

class HomePage extends StatefulWidget {
  const HomePage({
    super.key,
    this.api,
    this.role = 'resident',
    this.username = 'Utilisateur',
    this.demo = false,
    this.demoHouse,
    this.features = const <String, bool>{},
  });

  final SmartHomeApi? api;
  final String role;
  final String username;
  final bool demo;
  final DemoHouse? demoHouse;
  final Map<String, bool> features;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  late final DemoHouse _demo;
  int _tab = 0;
  Map<String, dynamic> _device = {};
  Map<String, dynamic> _measurements = {};
  Map<String, dynamic> _prediction = {};
  Map<String, dynamic> _energy = {};
  List<dynamic> _models = [];
  List<dynamic> _events = [];
  List<dynamic> _cards = [];
  List<dynamic> _history = [];
  String? _selectedModel;
  String _historySensor = 'temperature';
  String _selectedRoom = 'salon';
  bool _showRoof = true;
  String? _error;
  bool _commandBusy = false;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _demo = widget.demoHouse ?? DemoHouse();
    _refresh();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => _refresh());
  }

  Future<void> _refresh() async {
    if (widget.demo) {
      _demo.advance();
      final latest = _demo.latest();
      if (!mounted) return;
      setState(() {
        _device = (latest['device'] as Map<String, dynamic>?) ?? {};
        _measurements = (latest['measurements'] as Map<String, dynamic>?) ?? {};
        _prediction = _demo.prediction();
        _energy = _demo.solar();
        final modelResult = _demo.models();
        _models = (modelResult['models'] as List<dynamic>?) ?? [];
        _selectedModel = modelResult['selected'] as String?;
        _events = List<dynamic>.from(_demo.events);
        _history = _demo.historyFor(_historySensor);
        _error = null;
      });
      return;
    }
    final api = widget.api;
    if (api == null) return;
    try {
      final results = await Future.wait<dynamic>([
        api.latest(),
        api.predictions(),
        api.models(),
        api.events(),
      ]);
      final end = DateTime.now().toUtc();
      final historyResult = await api.history(
        sensor: _historySensor,
        start: end.subtract(const Duration(hours: 1)),
        end: end,
      );
      List<dynamic> cards = [];
      if (widget.role == 'admin') cards = await api.cards();
      if (!mounted) return;
      setState(() {
        _device = (results[0]['device'] as Map<String, dynamic>?) ?? {};
        _measurements = (results[0]['measurements'] as Map<String, dynamic>?) ?? {};
        _prediction = (results[1]['current'] as Map<String, dynamic>?) ?? {};
        _energy = (results[0]['energy'] as Map<String, dynamic>?) ?? {};
        _models = (results[2]['models'] as List<dynamic>?) ?? [];
        _selectedModel = results[2]['selected'] as String?;
        _events = (results[3] as List<dynamic>?) ?? [];
        _history = (historyResult['points'] as List<dynamic>?) ?? [];
        _cards = cards;
        _error = null;
      });
    } catch (error) {
      if (mounted) {
        setState(() => _error = error.toString().replaceFirst('Exception: ', ''));
      }
    }
  }

  Future<void> _loadHistory(String sensor) async {
    setState(() => _historySensor = sensor);
    if (widget.demo) {
      setState(() => _history = _demo.historyFor(sensor));
      return;
    }
    final api = widget.api;
    if (api == null) return;
    try {
      final end = DateTime.now().toUtc();
      final result = await api.history(
        sensor: sensor,
        start: end.subtract(const Duration(hours: 1)),
        end: end,
      );
      if (mounted) setState(() => _history = (result['points'] as List<dynamic>?) ?? []);
    } catch (error) {
      if (mounted) {
        setState(() => _error = error.toString().replaceFirst('Exception: ', ''));
      }
    }
  }

  Future<void> _command(String actuator, String value) async {
    if (_commandBusy) return;
    setState(() => _commandBusy = true);
    try {
      if (widget.demo) {
        final result = _demo.command(actuator, value);
        await _refresh();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(result['status'] == 'done'
                ? 'Commande confirmée · simulation locale'
                : result['reason']?.toString() ?? 'Commande refusée'),
          ));
        }
        return;
      }
      final api = widget.api!;
      final sent = await api.command(actuator, value);
      var status = sent;
      for (var attempt = 0; attempt < 8 && status['status'] == 'sent'; attempt++) {
        await Future<void>.delayed(const Duration(milliseconds: 900));
        status = await api.commandStatus(sent['id'] as String);
      }
      await _refresh();
      if (!mounted) return;
      final done = status['status'] == 'done';
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(done
            ? 'Commande confirmée par l’ESP32'
            : status['reason']?.toString() ?? 'Commande non confirmée'),
      ));
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _commandBusy = false);
    }
  }

  Future<void> _selectModel(String? id) async {
    if (id == null) return;
    if (widget.demo) {
      _demo.chooseModel(id);
      await _refresh();
      return;
    }
    try {
      await widget.api!.chooseModel(id);
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.toString().replaceFirst('Exception: ', ''))),
        );
      }
    }
  }

  Future<void> _toggleCard(Map<String, dynamic> card) async {
    try {
      await widget.api!.setCardActive(card['id'] as int, !(card['active'] == true));
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.toString().replaceFirst('Exception: ', ''))),
        );
      }
    }
  }

  void _logout() {
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const LoginPage()),
      (_) => false,
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    widget.api?.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final online = widget.demo || _device['online'] == true;
    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 24),
            child: Column(
              children: [
                _topBar(online),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  _errorBanner(_error!),
                ],
                const SizedBox(height: 20),
                if (_tab == 0) ..._dashboard(),
                if (_tab == 1) ..._rooms(),
                if (_tab == 2) ..._energy(),
                if (_tab == 3) ..._insights(),
                if (_tab == 4) ..._activity(),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: _bottomBar(),
    );
  }

  Widget _topBar(bool online) => Row(
        children: [
          const HouseMark(),
          const Spacer(),
          _statusChip(widget.demo ? 'Démo simulée' : online ? 'En ligne' : 'Hors ligne', widget.demo),
          IconButton(
            tooltip: 'Déconnexion',
            onPressed: _logout,
            icon: const Icon(Icons.logout_rounded, color: muted, size: 20),
          ),
        ],
      );

  List<Widget> _dashboard() => [
        Align(
          alignment: Alignment.centerLeft,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Bonjour, ${widget.username}', style: const TextStyle(color: muted, fontSize: 14)),
              const SizedBox(height: 4),
              const Text('Votre maison', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: ink)),
            ],
          ),
        ),
        const SizedBox(height: 17),
        _houseExplorer(),
        const SizedBox(height: 20),
        _sectionTitle('Capteurs', widget.demo ? 'SIMULÉS' : 'API'),
        const SizedBox(height: 10),
        _sensorGrid(),
        const SizedBox(height: 20),
        _sectionTitle('Commandes', widget.role == 'invite' ? 'Accès invité' : 'ESP32'),
        const SizedBox(height: 10),
        _quickControls(),
        const SizedBox(height: 12),
        _roomLightingCard(),
        if (widget.demo) ...[
          const SizedBox(height: 12),
          _demoScenarios(),
        ],
        const SizedBox(height: 20),
        _predictionCard(),
      ];

  List<Widget> _rooms() => [
        const Align(
          alignment: Alignment.centerLeft,
          child: Text('Pièces de la maison', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: ink)),
        ),
        const SizedBox(height: 6),
        const Text('Choisissez une pièce, zoomez la maquette et retirez le toit.', style: TextStyle(color: muted)),
        const SizedBox(height: 18),
        _houseExplorer(),
        const SizedBox(height: 18),
        _roomDetail(),
        const SizedBox(height: 18),
        _quickControls(),
      ];

  List<Widget> _energy() => [
        const Align(
          alignment: Alignment.centerLeft,
          child: Text('Production solaire', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: ink)),
        ),
        const SizedBox(height: 6),
        Text(widget.demo ? 'Estimation locale clairement simulée.' : 'Mesures API lorsqu’elles sont disponibles.', style: const TextStyle(color: muted)),
        const SizedBox(height: 18),
        if (widget.demo || _energy['available'] == true)
          _solarCard(widget.demo ? _demo.solar() : _energy, simulated: widget.demo || _energy['simulated'] == true)
        else
          _energyUnavailable(),
      ];

  List<Widget> _insights() => [
        const Align(
          alignment: Alignment.centerLeft,
          child: Text('Intelligence maison', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: ink)),
        ),
        const SizedBox(height: 6),
        const Text('La prédiction conseille ; les règles locales restent prioritaires.', style: TextStyle(color: muted)),
        const SizedBox(height: 18),
        _predictionCard(expanded: true),
        const SizedBox(height: 16),
        _card(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Modèles et évaluation', style: TextStyle(color: ink, fontWeight: FontWeight.w700)),
          const SizedBox(height: 10),
          ..._models.whereType<Map<String, dynamic>>().map((model) {
            final name = model['name']?.toString() ?? model['id'].toString();
            if (widget.demo) {
              return _modelInfo(name, 'DÉMO', 'Sélection simulée · métriques non affichées');
            }
            return _modelInfo(
              name,
              'F1 ${_metricPercent(model['f1'])}',
              'Précision ${_metricPercent(model['precision'])} · Rappel ${_metricPercent(model['recall'])}',
            );
          }),
          if (_models.isEmpty) const Text('Modèles indisponibles.', style: TextStyle(color: muted)),
          const SizedBox(height: 10),
          Text(
            widget.demo
                ? 'La démo simule la sélection et la prédiction, sans inventer de métriques d’évaluation.'
                : 'Scores du jeu de test fourni par l’API ; ils ne garantissent pas la précision sur votre maison.',
            style: const TextStyle(color: muted, fontSize: 12, height: 1.45),
          ),
        ])),
      ];

  List<Widget> _activity() => [
        const Align(
          alignment: Alignment.centerLeft,
          child: Text('Activité et historique', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: ink)),
        ),
        const SizedBox(height: 18),
        _historyCard(),
        const SizedBox(height: 18),
        _card(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Journal récent', style: TextStyle(color: ink, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          ..._events.whereType<Map<String, dynamic>>().map(_eventRow),
          if (_events.isEmpty) const Text('Aucune activité.', style: TextStyle(color: muted)),
        ])),
        if (widget.role == 'admin' && !widget.demo) ...[
          const SizedBox(height: 18),
          _badgesCard(),
        ],
      ];

  Widget _houseExplorer() => Column(
        children: [
          _card(
            padding: EdgeInsets.zero,
            child: SizedBox(
              height: 290,
              child: Stack(
                children: [
                  Positioned.fill(
                    child: InteractiveViewer(
                      minScale: .8,
                      maxScale: 3,
                      child: SizedBox.expand(
                        child: CustomPaint(
                          painter: HousePainter(
                            showRoof: _showRoof,
                            selectedRoom: _selectedRoom,
                            doorOpen: _actuatorOn('door'),
                            lightOn: roomLightOn(
                              (_device['state'] as Map?)?['actuators'] as Map?,
                              _selectedRoom,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  Positioned(
                    left: 14,
                    top: 14,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('MAISON CONNECTÉE', style: TextStyle(color: muted, fontSize: 9, letterSpacing: 1.2, fontWeight: FontWeight.w800)),
                      const SizedBox(height: 4),
                      Text(_device['name']?.toString() ?? 'Villa Les Oliviers', style: const TextStyle(color: ink, fontSize: 15, fontWeight: FontWeight.w800)),
                    ]),
                  ),
                  Positioned(
                    right: 10,
                    top: 10,
                    child: Tooltip(
                      message: _showRoof ? 'Retirer le toit pour voir l’intérieur' : 'Rétablir le toit et les panneaux',
                      child: IconButton.filled(
                        onPressed: () => setState(() => _showRoof = !_showRoof),
                        icon: Icon(_showRoof ? Icons.layers_outlined : Icons.home_outlined),
                        tooltip: _showRoof ? 'Retirer le toit' : 'Rétablir le toit',
                        style: IconButton.styleFrom(backgroundColor: Colors.white, foregroundColor: ink),
                      ),
                    ),
                  ),
                  Positioned(
                    left: 12,
                    right: 12,
                    bottom: 10,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      decoration: BoxDecoration(color: Colors.white.withOpacity(.9), borderRadius: BorderRadius.circular(14)),
                      child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                        Text('${_value('temperature', '°C')} · ${_value('humidity', '%')}', style: const TextStyle(color: ink, fontSize: 11, fontWeight: FontWeight.w700)),
                        Text(_showRoof ? 'Toit + panneaux' : 'Intérieur', style: TextStyle(color: muted, fontSize: 10)),
                      ]),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final room in ROOM_LIGHTS) ChoiceChip(
                label: Text(room.label),
                selected: _selectedRoom == room.id,
                onSelected: (_) => setState(() {
                  _selectedRoom = room.id;
                  _showRoof = false;
                }),
              ),
            ],
          ),
        ],
      );

  Widget _roomDetail() => _card(child: Column(children: [
        Row(children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(color: const Color(0xFFE8F4EC), borderRadius: BorderRadius.circular(14)),
            child: const Icon(Icons.room_outlined, color: green),
          ),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_roomLabel(_selectedRoom), style: const TextStyle(color: ink, fontWeight: FontWeight.w700, fontSize: 16)),
            const SizedBox(height: 4),
            Text(_showRoof ? 'Toit visible · retirez-le pour explorer l’intérieur.' : 'Vue intérieure · utilisez le geste de zoom et les commandes ci-dessous.', style: const TextStyle(color: muted, fontSize: 12, height: 1.4)),
          ])),
        ]),
        const Divider(height: 20),
        _deviceRow(
          roomLightActuator(_selectedRoom),
          'Lumière · ${_roomLabel(_selectedRoom)}',
          Icons.lightbulb_outline,
        ),
      ]));

  Widget _sensorGrid() => GridView.count(
        crossAxisCount: 2,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        mainAxisSpacing: 10,
        crossAxisSpacing: 10,
        childAspectRatio: 1.45,
        children: [
          _metric('Température', _value('temperature', '°C'), Icons.thermostat, const Color(0xFFFFF0DC)),
          _metric('Humidité', _value('humidity', '%'), Icons.water_drop_outlined, const Color(0xFFE9F2F5)),
          _metric('Luminosité', _value('light', 'lux'), Icons.wb_sunny_outlined, const Color(0xFFFFF5DC)),
          _metric('Présence', _presence(), Icons.motion_photos_on_outlined, const Color(0xFFE8F4EC)),
          _metric('Indice de gaz', _value('gas', ''), Icons.air_outlined, const Color(0xFFE7F4EE)),
          _metric('Distance', _value('distance', 'cm'), Icons.signposted_outlined, const Color(0xFFF0EDF6)),
          _metric('Contact porte', _doorContact(), Icons.door_front_door_outlined, const Color(0xFFEDF1F2)),
        ],
      );

  Widget _quickControls() => _card(child: Column(children: [
        _deviceRow('led', 'Éclairage du salon', Icons.lightbulb_outline),
        const Divider(height: 1),
        _deviceRow('fan', 'Ventilation', Icons.air_outlined),
        const Divider(height: 1),
        _deviceRow('door', 'Porte d’entrée', Icons.door_front_door_outlined),
        const Divider(height: 1),
        _deviceRow('buzzer', 'Alarme sonore', Icons.notifications_active_outlined),
        const Divider(height: 1),
        _deviceRow('pump', 'Arrosage du jardin', Icons.water_drop_outlined),
        const Divider(height: 1),
        _deviceRow('mode', 'Mode maison', Icons.autorenew_outlined),
      ]));

  Widget _roomLightingCard() {
    final actuators = (_device['state'] as Map?)?['actuators'] as Map?;
    final onCount = ROOM_LIGHTS
        .where((room) => roomLightOn(actuators, room.id))
        .length;
    return _card(child: ExpansionTile(
      title: const Text('Lumières par pièce', style: TextStyle(color: ink, fontWeight: FontWeight.w700)),
      subtitle: Text('$onCount/10 zones allumées · commandes indépendantes', style: const TextStyle(color: muted, fontSize: 11)),
      children: [
        for (var index = 0; index < ROOM_LIGHTS.length; index++) ...[
          if (index > 0) const Divider(height: 1),
          _deviceRow(
            ROOM_LIGHTS[index].actuator,
            ROOM_LIGHTS[index].label,
            Icons.lightbulb_outline,
          ),
        ],
      ],
    ));
  }

  Widget _demoScenarios() => _card(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('Scénarios de démonstration', style: TextStyle(color: ink, fontWeight: FontWeight.w700, fontSize: 13)),
        const SizedBox(height: 4),
        const Text('Mesures et alertes simulées localement.', style: TextStyle(color: muted, fontSize: 11)),
        const SizedBox(height: 10),
        Wrap(spacing: 7, runSpacing: 7, children: [
          _scenarioButton('Confort', 'confort'),
          _scenarioButton('Ventilation', 'ventilation'),
          _scenarioButton('Alerte air', 'alerteAir'),
          _scenarioButton('Absence', 'absence'),
        ]),
      ]));

  Widget _scenarioButton(String label, String id) => OutlinedButton(
        onPressed: () async {
          _demo.scenario(id);
          await _refresh();
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('$label · scénario simulé')),
            );
          }
        },
        style: OutlinedButton.styleFrom(
          foregroundColor: id == 'alerteAir' ? accent : green,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          minimumSize: const Size(0, 38),
        ),
        child: Text(label, style: const TextStyle(fontSize: 11)),
      );

  Widget _deviceRow(String actuator, String label, IconData icon) {
    final active = _actuatorOn(actuator);
    final allowed = _allowed(actuator);
    final state = actuator == 'mode'
        ? ((_device['state'] as Map?)?['mode']?.toString() ?? 'auto')
        : active
            ? 'Actif'
            : 'Inactif';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 9),
      child: Row(children: [
        Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(color: active ? const Color(0xFFFFF0DC) : canvas, borderRadius: BorderRadius.circular(12)),
          child: Icon(icon, size: 19, color: active ? accent : muted),
        ),
        const SizedBox(width: 11),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: const TextStyle(color: ink, fontWeight: FontWeight.w700, fontSize: 13)),
          const SizedBox(height: 3),
          Text(actuator == 'door' ? (active ? 'Ouverte · fermer explicitement' : 'Fermée') : actuator == 'mode' ? state : '$state · ${widget.demo ? 'simulation' : 'API'}', style: const TextStyle(color: muted, fontSize: 10)),
        ])),
        if (actuator == 'mode')
          DropdownButton<String>(
            value: state == 'manual' ? 'manual' : 'auto',
            items: const [
              DropdownMenuItem(value: 'auto', child: Text('Auto')),
              DropdownMenuItem(value: 'manual', child: Text('Manuel')),
            ],
            onChanged: allowed && !_commandBusy
                ? (String? value) {
                    if (value != null) _command('mode', value);
                  }
                : null,
          )
        else if (actuator == 'door')
          TextButton(
            onPressed: allowed && !_commandBusy
                ? () {
                    _command('door', active ? 'closed' : 'open');
                  }
                : null,
            child: Text(active ? 'Fermer' : 'Ouvrir'),
          )
        else
          Switch(
            value: active,
            onChanged: allowed && !_commandBusy
                ? (bool value) {
                    _command(actuator, value ? 'on' : 'off');
                  }
                : null,
          ),
      ]),
    );
  }

  Widget _predictionCard({bool expanded = false}) {
    final available = _prediction['available'] == true;
    final probability = _prediction['probability'] is num ? (_prediction['probability'] as num).toDouble() : null;
    final probabilityValue = probability ?? 0.0;
    final modelItems = _models.whereType<Map<String, dynamic>>().map((model) => DropdownMenuItem<String>(
          value: model['id'] as String?,
          child: Text(model['name']?.toString() ?? model['id'].toString(), overflow: TextOverflow.ellipsis),
        )).toList();
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(color: ink, borderRadius: BorderRadius.circular(22)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Icon(Icons.auto_awesome, color: Color(0xFFF0CA88), size: 21),
          const SizedBox(width: 9),
          const Expanded(child: Text('Présence estimée à 15 min', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700))),
          if (available && probability != null) Text('${(probabilityValue * 100).round()}%', style: const TextStyle(color: Color(0xFFF0CA88), fontSize: 25, fontWeight: FontWeight.w800)),
        ]),
        const SizedBox(height: 12),
        Text(
          available ? _prediction['suggestion']?.toString() ?? 'Prévision disponible' : _prediction['reason']?.toString() ?? 'Prédiction indisponible',
          style: const TextStyle(color: Color(0xFFD8E0D5), fontSize: 13, height: 1.4),
        ),
        if (available && probability != null) ...[
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: LinearProgressIndicator(value: probabilityValue.clamp(0, 1).toDouble(), minHeight: 6, backgroundColor: Colors.white.withOpacity(.15), color: const Color(0xFFF0CA88)),
          ),
        ],
        const SizedBox(height: 15),
        if (modelItems.isNotEmpty)
          DropdownButtonFormField<String>(
            value: modelItems.any((item) => item.value == _selectedModel) ? _selectedModel : modelItems.first.value,
            isDense: true,
            dropdownColor: const Color(0xFF294A40),
            style: const TextStyle(color: Colors.white, fontSize: 12),
            decoration: InputDecoration(filled: true, fillColor: Colors.white.withOpacity(.1), border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none)),
            items: modelItems,
            onChanged: _selectModel,
          )
        else
          const Text('Modèles indisponibles', style: TextStyle(color: Colors.white70, fontSize: 12)),
        if (_prediction['model_version'] != null) ...[
          const SizedBox(height: 10),
          Text('${_prediction['model_version']} · ${widget.demo ? 'SIMULÉ' : 'API'}', style: const TextStyle(color: Color(0xFFB8C9BC), fontSize: 10)),
        ],
        if (expanded && available) ...[
          const SizedBox(height: 12),
          Text('Horizon ${_prediction['horizon_min'] ?? '—'} min · le modèle conseille, les règles locales gardent la priorité.', style: const TextStyle(color: Color(0xFFB8C9BC), fontSize: 11)),
        ],
      ]),
    );
  }

  Widget _solarCard(Map<String, dynamic> solar, {required bool simulated}) {
    final assumptions = (solar['assumptions'] as Map<String, dynamic>?) ?? <String, dynamic>{};
    final weekly = (solar['weeklyEnergyKwh'] as List<dynamic>? ?? [])
        .whereType<num>()
        .toList();
    if (weekly.isEmpty) {
      final legacyWeekly = (solar['weekly'] as List<dynamic>? ?? []);
      weekly.addAll(legacyWeekly.map((item) {
        if (item is num) return item;
        if (item is Map) return number(item['energyKwh'] ?? item['value']);
        return null;
      }).whereType<num>());
    }
    final daily = number(solar['daily']);
    final today = number(solar['today']);
    final currentPower = number(solar['currentPowerKw']);

    String energyText(num? value, String unit) {
      if (value == null) return '— $unit';
      return '${value.toStringAsFixed(2)} $unit';
    }

    return Column(children: [
      Container(
        padding: const EdgeInsets.all(19),
        decoration: BoxDecoration(color: ink, borderRadius: BorderRadius.circular(22)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            const Icon(Icons.wb_sunny_outlined, color: Color(0xFFF0CA88), size: 25),
            const SizedBox(width: 9),
            Expanded(child: Text(
              simulated ? 'ESTIMATION SIMULÉE' : 'MESURE API',
              style: const TextStyle(color: Color(0xFFF0CA88), fontSize: 10, letterSpacing: 1.1, fontWeight: FontWeight.w800),
            )),
          ]),
          const SizedBox(height: 14),
          Text(energyText(daily, 'kWh'), style: const TextStyle(color: Colors.white, fontSize: 32, fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(
            simulated ? 'Estimation journalière · aucune mesure réelle' : 'Production journalière · mesure API',
            style: const TextStyle(color: Color(0xFFB8C9BC), fontSize: 12),
          ),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: Text('Moyenne de l’heure\n${energyText(currentPower, 'kW')}', style: const TextStyle(color: Color(0xFFD8E0D5), fontSize: 11, height: 1.4))),
            Expanded(child: Text('Aujourd’hui\n${energyText(today, 'kWh')}', style: const TextStyle(color: Color(0xFFD8E0D5), fontSize: 11, height: 1.4))),
          ]),
          if (weekly.isNotEmpty) ...[
            const SizedBox(height: 17),
            SizedBox(height: 130, child: CustomPaint(painter: SolarBarsPainter(values: weekly))),
          ],
        ]),
      ),
      const SizedBox(height: 12),
      _card(child: ExpansionTile(
        title: Text(
          simulated ? 'Hypothèses et formule' : 'Source de la mesure',
          style: const TextStyle(color: ink, fontWeight: FontWeight.w700),
        ),
        children: simulated
            ? <Widget>[
                Text('${assumptions['panelCount']} panneaux × ${assumptions['panelPowerWp']} Wp · irradiation supposée ${assumptions['irradianceKwhM2Day']} kWh/m²/jour · rendement ${((number(assumptions['performanceRatio']) ?? 0) * 100).round()} %.', style: const TextStyle(color: muted, height: 1.45)),
                const SizedBox(height: 8),
                Text(solar['formula']?.toString() ?? '', style: const TextStyle(color: accent, fontSize: 12)),
                const SizedBox(height: 6),
                Text(solar['powerFormula']?.toString() ?? '', style: const TextStyle(color: accent, fontSize: 12)),
                const SizedBox(height: 8),
                Text('Profil ${assumptions['location'] ?? 'indicatif'}. Ces hypothèses ne sont pas des mesures du compteur.', style: const TextStyle(color: muted, fontSize: 11, height: 1.4)),
              ]
            : <Widget>[
                Text('Ces valeurs sont fournies par l’API comme mesures réelles. Vérifiez leur provenance et leurs unités.', style: const TextStyle(color: muted, height: 1.45)),
              ],
      )),
    ]);
  }

  Widget _energyUnavailable() => _card(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Icon(Icons.wb_sunny_outlined, color: accent, size: 30),
        const SizedBox(height: 12),
        const Text('Production solaire indisponible', style: TextStyle(color: ink, fontWeight: FontWeight.w700, fontSize: 17)),
        const SizedBox(height: 7),
        const Text('En mode connecté, seule une mesure de production fournie par l’API serait affichée. Le capteur LDR ne suffit pas à calculer une énergie.', style: TextStyle(color: muted, height: 1.5)),
        const SizedBox(height: 12),
        Text('Aucune estimation inventée.', style: TextStyle(color: green, fontWeight: FontWeight.w700)),
      ]));

  Widget _historyCard() {
    final values = _history.map((point) => point is Map ? number(point['value']) : number(point)).where((value) => value != null).map((value) => value!).toList();
    return _card(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        const Expanded(child: Text('Évolution des mesures', style: TextStyle(color: ink, fontWeight: FontWeight.w700, fontSize: 16))),
        Text(widget.demo ? 'SIMULÉ' : 'API', style: TextStyle(color: muted, fontSize: 10)),
      ]),
      const SizedBox(height: 12),
      DropdownButtonFormField<String>(
        value: _historySensor,
        decoration: inputDecoration('Capteur', Icons.sensors_outlined),
        items: const [
          DropdownMenuItem(value: 'temperature', child: Text('Température')),
          DropdownMenuItem(value: 'humidity', child: Text('Humidité')),
          DropdownMenuItem(value: 'light', child: Text('Luminosité')),
          DropdownMenuItem(value: 'presence', child: Text('Présence')),
          DropdownMenuItem(value: 'gas', child: Text('Indice de gaz')),
          DropdownMenuItem(value: 'distance', child: Text('Distance')),
          DropdownMenuItem(value: 'door_open', child: Text('Contact porte')),
        ],
        onChanged: (String? value) {
          if (value != null) _loadHistory(value);
        },
      ),
      const SizedBox(height: 12),
      SizedBox(
        height: 125,
        child: values.length < 2
            ? const Center(child: Text('Historique indisponible ou données insuffisantes.', style: TextStyle(color: muted)))
            : CustomPaint(painter: HistoryLinePainter(values: values)),
      ),
      Text('Dernière heure · ${widget.demo ? 'série locale simulée' : 'points horodatés de l’API'}', style: const TextStyle(color: muted, fontSize: 10)),
    ]));
  }

  Widget _badgesCard() => _card(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('Badges RFID fictifs', style: TextStyle(color: ink, fontWeight: FontWeight.w700, fontSize: 16)),
        const SizedBox(height: 5),
        const Text('Révocation vérifiée côté serveur.', style: TextStyle(color: muted, fontSize: 11)),
        const SizedBox(height: 8),
        ..._cards.whereType<Map<String, dynamic>>().map((card) => ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(card['active'] == true ? Icons.badge_outlined : Icons.block_outlined, color: card['active'] == true ? green : accent),
              title: Text('${card['role']} · ${card['uid']}', style: const TextStyle(fontSize: 12)),
              trailing: TextButton(
                onPressed: () => _toggleCard(card),
                child: Text(card['active'] == true ? 'Révoquer' : 'Réactiver'),
              ),
            )),
      ]));

  Widget _eventRow(Map<String, dynamic> event) {
    final type = event['type']?.toString() ?? '';
    final alert = type.startsWith('alerte');
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(alert ? Icons.warning_amber_outlined : Icons.history, color: alert ? accent : green, size: 18),
        const SizedBox(width: 9),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(event['detail']?.toString() ?? type, style: const TextStyle(color: ink, fontSize: 12, height: 1.35)),
          const SizedBox(height: 3),
          Text(_eventTime(event['timestamp']), style: const TextStyle(color: muted, fontSize: 10)),
        ])),
      ]),
    );
  }

  Widget _metric(String label, String value, IconData icon, Color tint) => _card(
        padding: const EdgeInsets.all(13),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(width: 32, height: 32, decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(11)), child: Icon(icon, size: 17, color: ink)),
          const SizedBox(height: 9),
          Text(value, style: const TextStyle(color: ink, fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 2),
          Text(label, style: const TextStyle(color: muted, fontSize: 10)),
        ]),
      );

  String _metricPercent(dynamic value) {
    final metric = number(value);
    if (metric == null) return 'indisponible';
    return '${(metric * 100).toStringAsFixed(1)} %';
  }

  Widget _modelInfo(String name, String score, String description) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.memory_outlined, color: accent, size: 18),
          const SizedBox(width: 9),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Expanded(child: Text(name, style: const TextStyle(color: ink, fontWeight: FontWeight.w700, fontSize: 12))), Text(score, style: const TextStyle(color: green, fontWeight: FontWeight.w700, fontSize: 11))]),
            const SizedBox(height: 3),
            Text(description, style: const TextStyle(color: muted, fontSize: 10)),
          ])),
        ]),
      );

  Widget _sectionTitle(String title, String trailing) => Row(children: [
        Text(title, style: const TextStyle(color: ink, fontSize: 17, fontWeight: FontWeight.w800)),
        const Spacer(),
        Text(trailing, style: const TextStyle(color: muted, fontSize: 10)),
      ]);

  Widget _card({required Widget child, EdgeInsets padding = const EdgeInsets.all(16)}) => Container(
        width: double.infinity,
        padding: padding,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFE1E8E1)),
          boxShadow: [BoxShadow(color: ink.withOpacity(.05), blurRadius: 18, offset: const Offset(0, 7))],
        ),
        child: child,
      );

  Widget _statusChip(String label, bool demo) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 6),
        decoration: BoxDecoration(color: demo ? const Color(0xFFFFF3DC) : const Color(0xFFE8F4EC), borderRadius: BorderRadius.circular(18)),
        child: Text(label, style: TextStyle(fontSize: 10, color: demo ? const Color(0xFF8B5B24) : green, fontWeight: FontWeight.w700)),
      );

  Widget _errorBanner(String message) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: const Color(0xFFFFE9E7), borderRadius: BorderRadius.circular(14)),
        child: Row(children: [
          const Icon(Icons.wifi_off_rounded, color: Colors.red, size: 18),
          const SizedBox(width: 8),
          Expanded(child: Text(message, style: const TextStyle(color: Colors.red, fontSize: 12))),
          IconButton(onPressed: _refresh, icon: const Icon(Icons.refresh, color: Colors.red, size: 18)),
        ]),
      );

  Widget _bottomBar() => NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (index) => setState(() => _tab = index),
        backgroundColor: Colors.white,
        indicatorColor: const Color(0xFFFFF0DC),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded), label: 'Maison'),
          NavigationDestination(icon: Icon(Icons.room_outlined), selectedIcon: Icon(Icons.room_rounded), label: 'Pièces'),
          NavigationDestination(icon: Icon(Icons.wb_sunny_outlined), selectedIcon: Icon(Icons.wb_sunny_rounded), label: 'Énergie'),
          NavigationDestination(icon: Icon(Icons.insights_outlined), selectedIcon: Icon(Icons.insights_rounded), label: 'IA'),
          NavigationDestination(icon: Icon(Icons.history_outlined), selectedIcon: Icon(Icons.history_rounded), label: 'Activité'),
        ],
      );

  bool _allowed(String actuator) {
    if (widget.demo) return true;
    if (widget.role == 'admin' || widget.role == 'resident') {
      return actuator != 'pump' || widget.features['garden'] != false;
    }
    return actuator == 'led' || actuator == 'light_salon';
  }

  bool _actuatorOn(String actuator) {
    if (actuator == 'mode') return ((_device['state'] as Map?)?['mode']?.toString() ?? 'auto') == 'auto';
    final state = _device['state'] as Map?;
    final actuators = state?['actuators'] as Map?;
    // Le bouton historique `led` reste un alias du salon, pas une commande
    // globale des dix zones. Les deux noms partagent le même repli telemetry.
    for (final room in ROOM_LIGHTS) {
      if (room.actuator == actuator || (actuator == 'led' && room.id == 'salon')) {
        return roomLightOn(actuators, room.id);
      }
    }
    return isOn(actuators?[actuator]);
  }

  String _value(String key, String unit) {
    final reading = _measurements[key] as Map?;
    final raw = reading?['value'];
    if (raw == null) return '—';
    final value = number(raw);
    if (value == null) return raw.toString();
    final digits = key == 'temperature' ? 1 : 0;
    return '${value.toStringAsFixed(digits)}${unit.isEmpty ? '' : ' $unit'}';
  }

  String _presence() {
    final raw = (_measurements['presence'] as Map?)?['value'];
    if (raw == null) return '—';
    return number(raw) == 1 || raw == true ? 'Détectée' : 'Aucune';
  }

  String _doorContact() {
    final raw = (_measurements['door_open'] as Map?)?['value'];
    if (raw == null) return '—';
    return number(raw) == 1 || raw == true ? 'Ouverte' : 'Fermée';
  }

  String _roomLabel(String id) => roomLightLabel(id);

  String _eventTime(dynamic value) {
    final date = DateTime.tryParse(value?.toString() ?? '');
    if (date == null) return '';
    return '${date.toLocal().hour.toString().padLeft(2, '0')}:${date.toLocal().minute.toString().padLeft(2, '0')}';
  }
}

Map<String, bool> decodeFeatures(dynamic value) {
  if (value is! Map) return const <String, bool>{};
  final result = <String, bool>{};
  for (final entry in value.entries) {
    result[entry.key.toString()] = entry.value == true;
  }
  return result;
}

double? number(dynamic value) {
  if (value is num) return value.toDouble();
  final parsed = num.tryParse(value?.toString() ?? '');
  return parsed?.toDouble();
}
