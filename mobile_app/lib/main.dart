import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

const ink = Color(0xFF17212B);
const muted = Color(0xFF75818C);
const canvas = Color(0xFFF3F5F6);
const accent = Color(0xFFFF762E);
const green = Color(0xFF77B98A);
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
          colorScheme: ColorScheme.fromSeed(seedColor: accent),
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
    switch (method) {
      case 'POST':
        response =
            await _client.post(uri, headers: headers, body: jsonEncode(body));
      case 'PUT':
        response =
            await _client.put(uri, headers: headers, body: jsonEncode(body));
      default:
        response = await _client.get(uri, headers: headers);
    }
    final decoded =
        response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body);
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

  Future<Map<String, dynamic>> latest() => _request('/api/measurements/latest');
  Future<Map<String, dynamic>> predictions() =>
      _request('/api/predictions?limit=1');
  Future<Map<String, dynamic>> models() => _request('/api/predictions/models');

  Future<void> chooseModel(String id) async {
    await _request('/api/predictions/models',
        method: 'PUT', body: {'model_id': id});
  }

  Future<void> command(String actuator, String value) async {
    await _request('/api/commands',
        method: 'POST', body: {'actuator': actuator, 'value': value});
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
        builder: (_) => HomePage(api: api, role: result['role'] as String),
      ));
    } catch (error) {
      api.close();
      if (mounted) {
        setState(
            () => _error = error.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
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
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const HouseMark(),
                    const SizedBox(height: 32),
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
                    const Text('Connectez-vous pour retrouver votre maison.',
                        style: TextStyle(color: muted)),
                    const SizedBox(height: 28),
                    TextField(
                      controller: _username,
                      textInputAction: TextInputAction.next,
                      decoration:
                          inputDecoration('Utilisateur', Icons.person_outline),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _password,
                      obscureText: true,
                      onSubmitted: (_) => _login(),
                      decoration:
                          inputDecoration('Mot de passe', Icons.lock_outline),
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
                              borderRadius: BorderRadius.circular(16)),
                        ),
                        child: _busy
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child:
                                    CircularProgressIndicator(strokeWidth: 2))
                            : const Text('Se connecter'),
                      ),
                    ),
                    const SizedBox(height: 12),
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
          borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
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
                color: ink, borderRadius: BorderRadius.circular(14)),
            child: const Icon(Icons.home_rounded, color: Colors.white),
          ),
          const SizedBox(width: 11),
          const Text('NESTORA',
              style: TextStyle(
                  fontSize: 13,
                  letterSpacing: 2,
                  color: ink,
                  fontWeight: FontWeight.w800)),
        ],
      );
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.api, required this.role});

  final SmartHomeApi api;
  final String role;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  int _tab = 0;
  Map<String, dynamic> _device = {};
  Map<String, dynamic> _measurements = {};
  Map<String, dynamic> _prediction = {};
  List<dynamic> _models = [];
  String? _selectedModel;
  String? _error;
  bool _commandBusy = false;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _refresh();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => _refresh());
  }

  Future<void> _refresh() async {
    try {
      final results = await Future.wait([
        widget.api.latest(),
        widget.api.predictions(),
        widget.api.models(),
      ]);
      if (!mounted) return;
      setState(() {
        _device = (results[0]['device'] as Map<String, dynamic>?) ?? {};
        _measurements =
            (results[0]['measurements'] as Map<String, dynamic>?) ?? {};
        _prediction = (results[1]['current'] as Map<String, dynamic>?) ?? {};
        _models = (results[2]['models'] as List<dynamic>?) ?? [];
        _selectedModel = results[2]['selected'] as String?;
        _error = null;
      });
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString().replaceFirst('Exception: ', '');
        });
      }
    }
  }

  Future<void> _command(String actuator, String value) async {
    setState(() => _commandBusy = true);
    try {
      await widget.api.command(actuator, value);
      await _refresh();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Commande envoyée à la maison')),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
              content: Text(error.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _commandBusy = false);
    }
  }

  Future<void> _selectModel(String? id) async {
    if (id == null) return;
    setState(() => _selectedModel = id);
    try {
      await widget.api.chooseModel(id);
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
              content: Text(error.toString().replaceFirst('Exception: ', ''))),
        );
      }
    }
  }

  void _logout() {
    widget.api.close();
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const LoginPage()),
      (_) => false,
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final online = _device['online'] == true;
    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: CustomScrollView(
            slivers: [
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
                sliver: SliverList(
                  delegate: SliverChildListDelegate([
                    _topBar(online),
                    if (_error != null) ...[
                      const SizedBox(height: 14),
                      _errorBanner(_error!),
                    ],
                    const SizedBox(height: 22),
                    if (_tab == 0) ..._dashboard(),
                    if (_tab == 1) ..._insights(),
                    if (_tab == 2) ..._devices(),
                    const SizedBox(height: 18),
                    _bottomBar(),
                  ]),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _topBar(bool online) => Row(
        children: [
          const HouseMark(),
          const Spacer(),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            decoration: BoxDecoration(
                color: online ? const Color(0xFFE7F4EA) : Colors.white,
                borderRadius: BorderRadius.circular(20)),
            child: Row(children: [
              Icon(Icons.circle, size: 8, color: online ? green : muted),
              const SizedBox(width: 6),
              Text(online ? 'En ligne' : 'Hors ligne',
                  style:
                      TextStyle(fontSize: 12, color: online ? green : muted)),
            ]),
          ),
          IconButton(
            tooltip: 'Déconnexion',
            onPressed: _logout,
            icon: const Icon(Icons.logout_rounded, color: muted, size: 20),
          ),
        ],
      );

  List<Widget> _dashboard() => [
        Text('Bonjour 👋', style: TextStyle(color: muted, fontSize: 14)),
        const SizedBox(height: 4),
        const Text('Votre maison',
            style: TextStyle(
                fontSize: 27, fontWeight: FontWeight.w800, color: ink)),
        const SizedBox(height: 16),
        _houseCard(),
        const SizedBox(height: 16),
        _sectionTitle('En un coup d’œil', 'Temps réel'),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
              child: _metric('Température', _value('temperature', '°C'),
                  Icons.thermostat, const Color(0xFFFFEFE5))),
          const SizedBox(width: 10),
          Expanded(
              child: _metric('Humidité', _value('humidity', '%'),
                  Icons.water_drop_outlined, const Color(0xFFE9F2FA))),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
              child: _metric('Luminosité', _value('light', 'lux'),
                  Icons.wb_sunny_outlined, const Color(0xFFFFF5D9))),
          const SizedBox(width: 10),
          Expanded(
              child: _metric('Présence', _presence(),
                  Icons.motion_photos_on_outlined, const Color(0xFFEAF4EC))),
        ]),
        const SizedBox(height: 18),
        _sectionTitle('Prédiction IA', 'Horizon 15 min'),
        const SizedBox(height: 10),
        _predictionCard(),
        const SizedBox(height: 18),
        _sectionTitle('Raccourcis', 'Maison'),
        const SizedBox(height: 10),
        _quickControls(),
      ];

  List<Widget> _insights() => [
        const Text('Intelligence artificielle',
            style: TextStyle(
                fontSize: 25, fontWeight: FontWeight.w800, color: ink)),
        const SizedBox(height: 6),
        const Text('Choisissez le modèle qui analyse votre maison.',
            style: TextStyle(color: muted)),
        const SizedBox(height: 18),
        _predictionCard(expanded: true),
        const SizedBox(height: 14),
        _card(
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('À propos des modèles',
                style: TextStyle(color: ink, fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            _modelInfo('Random Forest', 'F1 84,5 %',
                'Meilleur résultat sur les données de test.'),
            const Divider(height: 22),
            _modelInfo('Régression logistique', 'F1 82,7 %',
                'Modèle plus léger et rapide à interpréter.'),
            const SizedBox(height: 10),
            const Text(
              'Résultats évalués sur des données synthétiques ; ils ne garantissent pas la précision dans une vraie maison.',
              style: TextStyle(color: muted, fontSize: 12, height: 1.45),
            ),
          ]),
        ),
      ];

  List<Widget> _devices() => [
        const Text('Équipements',
            style: TextStyle(
                fontSize: 25, fontWeight: FontWeight.w800, color: ink)),
        const SizedBox(height: 6),
        const Text('Contrôlez les appareils connectés.',
            style: TextStyle(color: muted)),
        const SizedBox(height: 18),
        _quickControls(expanded: true),
        const SizedBox(height: 14),
        _card(
          child: Row(children: [
            const Icon(Icons.sensors_rounded, color: accent),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Passerelle ESP32',
                        style:
                            TextStyle(fontWeight: FontWeight.w700, color: ink)),
                    Text(_device['name']?.toString() ?? 'Maison - salon',
                        style: const TextStyle(color: muted, fontSize: 12)),
                  ]),
            ),
            _statusChip(_device['online'] == true),
          ]),
        ),
      ];

  Widget _houseCard() => Container(
        height: 264,
        decoration: BoxDecoration(
          color: const Color(0xFFE9F0EF),
          borderRadius: BorderRadius.circular(26),
          boxShadow: [
            BoxShadow(
                color: ink.withValues(alpha: .13),
                blurRadius: 22,
                offset: const Offset(0, 10)),
          ],
        ),
        clipBehavior: Clip.antiAlias,
        child: LayoutBuilder(builder: (context, constraints) {
          final width = constraints.maxWidth;
          return Stack(
            children: [
              Positioned.fill(child: CustomPaint(painter: HousePainter())),
              const Positioned(
                left: 18,
                top: 17,
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('MAISON CONNECTÉE',
                          style: TextStyle(
                              color: Color(0xFF657D81),
                              fontSize: 9,
                              letterSpacing: 1.5,
                              fontWeight: FontWeight.w800)),
                      SizedBox(height: 4),
                      Text('Maison familiale',
                          style: TextStyle(
                              color: Color(0xFF263B3C),
                              fontSize: 15,
                              fontWeight: FontWeight.w800)),
                    ]),
              ),
              Positioned(
                right: 14,
                top: 14,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 9, vertical: 6),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: .8),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: const Color(0xFFDCE6E3)),
                  ),
                  child: const Row(children: [
                    Icon(Icons.threed_rotation,
                        color: Color(0xFF52736E), size: 13),
                    SizedBox(width: 5),
                    Text('VUE 3D',
                        style: TextStyle(
                            color: Color(0xFF52736E),
                            fontSize: 9,
                            letterSpacing: .7,
                            fontWeight: FontWeight.w700)),
                  ]),
                ),
              ),
              _houseActuatorHotspot(
                'mode',
                'Mode automatique',
                Icons.solar_power_rounded,
                left: width * .59,
                top: width * .22,
              ),
              _houseActuatorHotspot(
                'led',
                'Éclairage',
                Icons.lightbulb_rounded,
                left: width * .25,
                top: width * .39,
              ),
              _houseActuatorHotspot(
                'fan',
                'Ventilateur',
                Icons.air_rounded,
                left: width * .56,
                top: width * .36,
              ),
              _houseActuatorHotspot(
                'door',
                'Porte',
                Icons.door_front_door_rounded,
                left: width * .40,
                top: width * .45,
              ),
              _houseActuatorHotspot(
                'buzzer',
                'Avertisseur sonore',
                Icons.notifications_active_rounded,
                left: width * .73,
                top: width * .38,
              ),
              Positioned(
                left: 12,
                right: 12,
                bottom: 9,
                child: _houseSensorReadouts(),
              ),
            ],
          );
        }),
      );

  Widget _houseActuatorHotspot(
    String actuator,
    String label,
    IconData icon, {
    required double left,
    required double top,
  }) {
    final isOn = _actuatorOn(actuator);
    final action = actuator == 'door'
        ? (isOn ? 'closed' : 'open')
        : actuator == 'mode'
            ? (isOn ? 'manual' : 'auto')
            : (isOn ? 'off' : 'on');
    final state = actuator == 'mode'
        ? (isOn ? 'automatique' : 'manuel')
        : actuator == 'door'
            ? (isOn ? 'fermer' : 'ouvrir')
            : (isOn ? 'activé' : 'désactivé');
    return Positioned(
      left: left,
      top: top,
      child: Tooltip(
        message: '$label · $state',
        child: Semantics(
          button: true,
          label: '$label, $state',
          child: Material(
            color: Colors.transparent,
            shape: const CircleBorder(),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: _commandBusy ? null : () => _command(actuator, action),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: isOn ? const Color(0xFFFFF1D2) : Colors.white,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: isOn
                        ? const Color(0xFFF4AE4D)
                        : const Color(0xFFD5E1DD),
                    width: 1.5,
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: const Color(0xFF314A47).withValues(alpha: .18),
                      blurRadius: 9,
                      offset: const Offset(0, 3),
                    ),
                  ],
                ),
                child: Icon(
                  icon,
                  size: 17,
                  color:
                      isOn ? const Color(0xFFE89A32) : const Color(0xFF58736E),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _houseSensorReadouts() => Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 6),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: .94),
          borderRadius: BorderRadius.circular(15),
          border: Border.all(color: const Color(0xFFDCE6E3)),
          boxShadow: [
            BoxShadow(
              color: const Color(0xFF314A47).withValues(alpha: .12),
              blurRadius: 12,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: Row(children: [
          _houseSensor('Temp.', _value('temperature', '°C'),
              Icons.thermostat_rounded, 'Température'),
          _houseSensor('Humid.', _value('humidity', '%'),
              Icons.water_drop_outlined, 'Humidité'),
          _houseSensor('Lumière', _value('light', 'lux'),
              Icons.wb_sunny_outlined, 'Luminosité'),
          _houseSensor('Présence', _presence(), Icons.motion_photos_on_outlined,
              'Présence'),
        ]),
      );

  Widget _houseSensor(
    String label,
    String value,
    IconData icon,
    String fullLabel,
  ) =>
      Expanded(
        child: Semantics(
          label: '$fullLabel : $value',
          button: true,
          child: InkWell(
            borderRadius: BorderRadius.circular(9),
            onTap: () => ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('$fullLabel : $value'),
                duration: const Duration(seconds: 2),
              ),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Icon(icon, size: 11, color: const Color(0xFF6D8882)),
                  const SizedBox(width: 2),
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                          color: Color(0xFF71817D), fontSize: 8),
                    ),
                  ),
                ]),
                const SizedBox(height: 2),
                Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                      color: Color(0xFF304542),
                      fontSize: 9,
                      fontWeight: FontWeight.w800),
                ),
              ]),
            ),
          ),
        ),
      );

  Widget _predictionCard({bool expanded = false}) {
    final isAvailable = _prediction['available'] == true;
    final probability = (_prediction['probability'] as num?)?.toDouble();
    final modelNames = _models
        .whereType<Map<String, dynamic>>()
        .map((model) => DropdownMenuItem<String>(
              value: model['id'] as String,
              child: Text(model['name'] as String,
                  overflow: TextOverflow.ellipsis),
            ))
        .toList();
    return Container(
      padding: const EdgeInsets.all(17),
      decoration:
          BoxDecoration(color: ink, borderRadius: BorderRadius.circular(22)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: .1),
                borderRadius: BorderRadius.circular(13)),
            child: const Icon(Icons.auto_awesome,
                color: Color(0xFFFFC16C), size: 19),
          ),
          const SizedBox(width: 10),
          const Expanded(
            child: Text('Présence estimée',
                style: TextStyle(
                    color: Colors.white, fontWeight: FontWeight.w700)),
          ),
          if (isAvailable && probability != null)
            Text('${(probability * 100).round()}%',
                style: const TextStyle(
                    color: Color(0xFFFFC16C),
                    fontSize: 25,
                    fontWeight: FontWeight.w800)),
        ]),
        const SizedBox(height: 13),
        Text(
          isAvailable
              ? (_prediction['suggestion']?.toString() ??
                  'Prévision disponible')
              : (_prediction['reason']?.toString() ?? 'En attente des mesures'),
          style: const TextStyle(color: Color(0xFFD8E0E5), fontSize: 13),
        ),
        if (isAvailable && probability != null) ...[
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: LinearProgressIndicator(
              value: probability.clamp(0, 1),
              minHeight: 6,
              backgroundColor: Colors.white.withValues(alpha: .15),
              color: const Color(0xFFFFA457),
            ),
          ),
        ],
        const SizedBox(height: 16),
        Row(children: [
          const Expanded(
            child: Text('Modèle de prédiction',
                style: TextStyle(color: Color(0xFFB8C5CD), fontSize: 12)),
          ),
          if (modelNames.isNotEmpty)
            SizedBox(
              width: expanded ? 205 : 170,
              child: DropdownButtonFormField<String>(
                initialValue:
                    modelNames.any((item) => item.value == _selectedModel)
                        ? _selectedModel
                        : modelNames.first.value,
                isDense: true,
                dropdownColor: const Color(0xFF273541),
                iconEnabledColor: Colors.white,
                style: const TextStyle(color: Colors.white, fontSize: 12),
                decoration: InputDecoration(
                  filled: true,
                  fillColor: Colors.white.withValues(alpha: .1),
                  contentPadding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide.none),
                ),
                items: modelNames,
                onChanged: _selectModel,
              ),
            )
          else
            const Text('Chargement…',
                style: TextStyle(color: Colors.white70, fontSize: 12)),
        ]),
        if (isAvailable && _prediction['model_version'] != null) ...[
          const SizedBox(height: 11),
          Text('Version ${_prediction['model_version']} · données synthétiques',
              style: const TextStyle(color: Color(0xFF9EADB7), fontSize: 10)),
        ],
      ]),
    );
  }

  Widget _quickControls({bool expanded = false}) {
    final controls = [
      ('led', 'Lumière', Icons.lightbulb_outline_rounded),
      ('fan', 'Ventilateur', Icons.air_rounded),
      ('door', 'Porte', Icons.door_front_door_outlined),
      ('buzzer', 'Avertisseur', Icons.notifications_active_outlined),
      ('mode', 'Mode auto', Icons.autorenew_rounded),
    ];
    return GridView.count(
      crossAxisCount: expanded ? 2 : 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 10,
      crossAxisSpacing: 10,
      childAspectRatio: expanded ? 1.55 : 1.8,
      children: controls.map((control) {
        final (actuator, label, icon) = control;
        final isOn = _actuatorOn(actuator);
        final value = actuator == 'door'
            ? (isOn ? 'closed' : 'open')
            : actuator == 'mode'
                ? (isOn ? 'manual' : 'auto')
                : (isOn ? 'off' : 'on');
        final status = actuator == 'door'
            ? (isOn ? 'Fermer' : 'Ouvrir')
            : actuator == 'mode'
                ? (isOn ? 'Automatique' : 'Manuel')
                : (isOn ? 'Activé' : 'Désactivé');
        return InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: _commandBusy ? null : () => _command(actuator, value),
          child: _card(
            padding: const EdgeInsets.all(13),
            child: Row(children: [
              Container(
                width: 35,
                height: 35,
                decoration: BoxDecoration(
                    color: isOn ? const Color(0xFFFFEFE5) : canvas,
                    borderRadius: BorderRadius.circular(12)),
                child: Icon(icon, size: 18, color: isOn ? accent : muted),
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            color: ink,
                            fontSize: 12,
                            fontWeight: FontWeight.w700)),
                    const SizedBox(height: 3),
                    Text(status,
                        style: const TextStyle(color: muted, fontSize: 10)),
                  ],
                ),
              ),
              Icon(isOn ? Icons.toggle_on : Icons.toggle_off,
                  size: 29, color: isOn ? accent : const Color(0xFFADB6BD)),
            ]),
          ),
        );
      }).toList(),
    );
  }

  bool _actuatorOn(String actuator) {
    if (actuator == 'mode') {
      return (_device['state']?['mode'] ?? 'auto') == 'auto';
    }
    final value = _device['state']?['actuators']?[actuator];
    return value == true || value == 'on' || value == 'open';
  }

  String _value(String key, String unit) {
    final value = _measurements[key]?['value'];
    if (value == null) return '—';
    final number = (value as num).toDouble();
    return '${number.toStringAsFixed(key == 'temperature' ? 1 : 0)} $unit';
  }

  String _presence() {
    final value = _measurements['presence']?['value'];
    if (value == null) return '—';
    return (value as num) > 0 ? 'Détectée' : 'Aucune';
  }

  Widget _metric(String label, String value, IconData icon, Color tint) =>
      _card(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
                color: tint, borderRadius: BorderRadius.circular(11)),
            child: Icon(icon, size: 18, color: ink),
          ),
          const SizedBox(height: 11),
          Text(value,
              style: const TextStyle(
                  color: ink, fontWeight: FontWeight.w800, fontSize: 17)),
          const SizedBox(height: 2),
          Text(label, style: const TextStyle(color: muted, fontSize: 11)),
        ]),
      );

  Widget _sectionTitle(String title, String trailing) => Row(
        children: [
          Text(title,
              style: const TextStyle(
                  color: ink, fontSize: 16, fontWeight: FontWeight.w800)),
          const Spacer(),
          Text(trailing, style: const TextStyle(color: muted, fontSize: 11)),
        ],
      );

  Widget _card(
          {required Widget child,
          EdgeInsets padding = const EdgeInsets.all(15)}) =>
      Container(
        padding: padding,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(19),
          border: Border.all(color: const Color(0xFFE9ECEF)),
        ),
        child: child,
      );

  Widget _modelInfo(String name, String score, String description) => Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.memory_rounded, color: accent, size: 19),
          const SizedBox(width: 9),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(
                    child: Text(name,
                        style: const TextStyle(
                            color: ink,
                            fontWeight: FontWeight.w700,
                            fontSize: 13))),
                Text(score,
                    style: const TextStyle(
                        color: green,
                        fontWeight: FontWeight.w700,
                        fontSize: 11)),
              ]),
              const SizedBox(height: 3),
              Text(description,
                  style: const TextStyle(color: muted, fontSize: 11)),
            ]),
          ),
        ],
      );

  Widget _statusChip(bool online) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
        decoration: BoxDecoration(
            color: online ? const Color(0xFFEAF4EC) : canvas,
            borderRadius: BorderRadius.circular(14)),
        child: Text(online ? 'En ligne' : 'Hors ligne',
            style: TextStyle(fontSize: 10, color: online ? green : muted)),
      );

  Widget _errorBanner(String message) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
            color: const Color(0xFFFFE9E7),
            borderRadius: BorderRadius.circular(14)),
        child: Row(children: [
          const Icon(Icons.wifi_off_rounded, color: Colors.red, size: 18),
          const SizedBox(width: 8),
          Expanded(
              child: Text(message,
                  style: const TextStyle(color: Colors.red, fontSize: 12))),
          IconButton(
              onPressed: _refresh,
              icon: const Icon(Icons.refresh, color: Colors.red, size: 18)),
        ]),
      );

  Widget _bottomBar() => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
        decoration: BoxDecoration(
            color: Colors.white, borderRadius: BorderRadius.circular(20)),
        child: Row(
          children: [
            _navItem(0, Icons.home_outlined, 'Maison'),
            _navItem(1, Icons.insights_outlined, 'Prédictions'),
            _navItem(2, Icons.devices_other_outlined, 'Appareils'),
          ],
        ),
      );

  Widget _navItem(int index, IconData icon, String label) => Expanded(
        child: InkWell(
          borderRadius: BorderRadius.circular(15),
          onTap: () => setState(() => _tab = index),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 9),
            decoration: BoxDecoration(
                color: _tab == index
                    ? const Color(0xFFFFEFE5)
                    : Colors.transparent,
                borderRadius: BorderRadius.circular(15)),
            child: Column(children: [
              Icon(icon, size: 19, color: _tab == index ? accent : muted),
              const SizedBox(height: 3),
              Text(label,
                  style: TextStyle(
                      fontSize: 10,
                      color: _tab == index ? accent : muted,
                      fontWeight: FontWeight.w600)),
            ]),
          ),
        ),
      );
}

class HousePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final background = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Color(0xFFF7FAF8), Color(0xFFE7F0EC)],
      ).createShader(Offset.zero & size);
    canvas.drawRect(Offset.zero & size, background);

    final scale = size.width / 390;
    canvas.save();
    canvas.scale(scale, scale);
    Path polygon(List<Offset> points) => Path()..addPolygon(points, true);

    void face(List<Offset> points, Color color,
        {Color? edge, double width = 1}) {
      canvas.drawPath(
        polygon(points),
        Paint()
          ..color = color
          ..style = PaintingStyle.fill,
      );
      if (edge != null) {
        canvas.drawPath(
          polygon(points),
          Paint()
            ..color = edge
            ..style = PaintingStyle.stroke
            ..strokeWidth = width
            ..strokeJoin = StrokeJoin.round,
        );
      }
    }

    final fineLine = Paint()
      ..color = const Color(0xFFCADBD3)
      ..strokeWidth = 1
      ..style = PaintingStyle.stroke;

    final sunGlow = Paint()
      ..shader = const RadialGradient(
        colors: [Color(0xFFFFE7AA), Color(0x00FFE7AA)],
      ).createShader(
          Rect.fromCircle(center: const Offset(329, 54), radius: 34));
    canvas.drawCircle(const Offset(329, 54), 34, sunGlow);
    canvas.drawCircle(
      const Offset(329, 54),
      12,
      Paint()..color = const Color(0xFFFFD47E),
    );
    canvas.drawCircle(
      const Offset(329, 54),
      9,
      Paint()..color = const Color(0xFFFFE6AC),
    );

    final lawn = Paint()
      ..shader = const LinearGradient(
        colors: [Color(0xFFD8E9D7), Color(0xFFBFD8C2)],
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
      ).createShader(const Rect.fromLTWH(42, 133, 315, 105));
    canvas.drawOval(const Rect.fromLTWH(41, 143, 310, 87), lawn);
    canvas.drawOval(
      const Rect.fromLTWH(66, 173, 260, 50),
      Paint()..color = const Color(0x25394B43),
    );
    canvas.drawOval(
      const Rect.fromLTWH(78, 177, 235, 37),
      Paint()..color = const Color(0x18394B43),
    );

    // Narrow paving stones lead from the entrance through the garden.
    face(
      const [
        Offset(166, 206),
        Offset(193, 205),
        Offset(150, 239),
        Offset(126, 238),
      ],
      const Color(0xFFE7E6DB),
    );
    face(
      const [
        Offset(161, 214),
        Offset(183, 213),
        Offset(179, 217),
        Offset(156, 218),
      ],
      const Color(0xFFD2D5C9),
    );
    face(
      const [
        Offset(150, 223),
        Offset(172, 221),
        Offset(167, 225),
        Offset(145, 227),
      ],
      const Color(0xFFD2D5C9),
    );

    // House walls and their crisp sunlit edges.
    face(
      const [
        Offset(83, 128),
        Offset(193, 181),
        Offset(193, 224),
        Offset(83, 169),
      ],
      const Color(0xFFEDE9DE),
      edge: const Color(0xFFD8D5CB),
    );
    face(
      const [
        Offset(193, 181),
        Offset(309, 127),
        Offset(309, 170),
        Offset(193, 224),
      ],
      const Color(0xFFF7F5EC),
      edge: const Color(0xFFDDDCD2),
    );
    face(
      const [
        Offset(79, 169),
        Offset(193, 224),
        Offset(193, 232),
        Offset(79, 177),
      ],
      const Color(0xFFD0CFC3),
    );
    face(
      const [
        Offset(193, 224),
        Offset(309, 170),
        Offset(309, 178),
        Offset(193, 232),
      ],
      const Color(0xFFE1DED2),
    );

    // Roof planes, fascia and ridge create the isometric silhouette.
    face(
      const [
        Offset(61, 128),
        Offset(187, 61),
        Offset(212, 74),
        Offset(86, 145),
      ],
      const Color(0xFFD9D5CA),
      edge: const Color(0xFFC6C8BE),
      width: 1.4,
    );
    face(
      const [
        Offset(187, 61),
        Offset(331, 128),
        Offset(309, 143),
        Offset(212, 91),
      ],
      const Color(0xFFE8E5DB),
      edge: const Color(0xFFCFD1C8),
      width: 1.4,
    );
    face(
      const [
        Offset(86, 145),
        Offset(212, 74),
        Offset(212, 83),
        Offset(89, 153),
      ],
      const Color(0xFFB9C1BA),
    );
    face(
      const [
        Offset(212, 83),
        Offset(309, 135),
        Offset(309, 143),
        Offset(212, 91),
      ],
      const Color(0xFFD0D2C9),
    );
    canvas.drawLine(
      const Offset(187, 61),
      const Offset(212, 74),
      Paint()
        ..color = const Color(0xFFBFC4BC)
        ..strokeWidth = 2,
    );

    // Subtle standing seams on the pale roof.
    for (var i = 0; i < 4; i++) {
      final startX = 83.0 + i * 27;
      canvas.drawLine(
        Offset(startX, 116 - i * 14),
        Offset(startX + 8, 121 - i * 14),
        fineLine,
      );
    }

    // Deep blue photovoltaic array with glass highlights and cell dividers.
    face(
      const [
        Offset(220, 91),
        Offset(295, 128),
        Offset(276, 139),
        Offset(201, 101),
      ],
      const Color(0xFF34576B),
      edge: const Color(0xFF274958),
      width: 1.5,
    );
    face(
      const [
        Offset(224, 94),
        Offset(251, 107),
        Offset(243, 112),
        Offset(216, 98),
      ],
      const Color(0xFF6893A1),
    );
    face(
      const [
        Offset(255, 109),
        Offset(283, 123),
        Offset(275, 128),
        Offset(247, 114),
      ],
      const Color(0xFF6893A1),
    );
    canvas.drawLine(
      const Offset(238, 99),
      const Offset(219, 110),
      Paint()
        ..color = const Color(0xFFADC9CB)
        ..strokeWidth = 1,
    );
    canvas.drawLine(
      const Offset(257, 108),
      const Offset(238, 119),
      Paint()
        ..color = const Color(0xFFADC9CB)
        ..strokeWidth = 1,
    );
    canvas.drawLine(
      const Offset(276, 118),
      const Offset(257, 129),
      Paint()
        ..color = const Color(0xFFADC9CB)
        ..strokeWidth = 1,
    );
    canvas.drawLine(
      const Offset(215, 100),
      const Offset(282, 134),
      Paint()
        ..color = const Color(0xFFADC9CB)
        ..strokeWidth = 1,
    );

    // Front windows.
    face(
      const [
        Offset(103, 143),
        Offset(135, 159),
        Offset(135, 183),
        Offset(103, 167),
      ],
      const Color(0xFF59747A),
      edge: const Color(0xFFC5C9BF),
      width: 2,
    );
    face(
      const [
        Offset(108, 147),
        Offset(130, 158),
        Offset(130, 177),
        Offset(108, 166),
      ],
      const Color(0xFFA8CDD0),
    );
    face(
      const [
        Offset(108, 147),
        Offset(130, 158),
        Offset(120, 166),
      ],
      const Color(0xFFC6DFDD),
    );
    canvas.drawLine(
      const Offset(119, 152),
      const Offset(119, 172),
      Paint()
        ..color = const Color(0xFF68868A)
        ..strokeWidth = 1.5,
    );

    face(
      const [
        Offset(225, 160),
        Offset(256, 146),
        Offset(256, 170),
        Offset(225, 184),
      ],
      const Color(0xFF607C7F),
      edge: const Color(0xFFD5D2C7),
      width: 2,
    );
    face(
      const [
        Offset(230, 162),
        Offset(251, 153),
        Offset(251, 167),
        Offset(230, 177),
      ],
      const Color(0xFF9DC5C8),
    );
    face(
      const [
        Offset(230, 162),
        Offset(251, 153),
        Offset(242, 165),
      ],
      const Color(0xFFC5DDDA),
    );

    // Entry door, step and handle.
    face(
      const [
        Offset(160, 174),
        Offset(182, 185),
        Offset(182, 215),
        Offset(160, 204),
      ],
      const Color(0xFF887F70),
      edge: const Color(0xFFCECABE),
      width: 2,
    );
    face(
      const [
        Offset(164, 179),
        Offset(178, 186),
        Offset(178, 209),
        Offset(164, 202),
      ],
      const Color(0xFF9D8F7A),
    );
    canvas.drawCircle(
      const Offset(175, 197),
      1.5,
      Paint()..color = const Color(0xFFFFD27B),
    );
    face(
      const [
        Offset(156, 205),
        Offset(183, 218),
        Offset(190, 214),
        Offset(164, 201),
      ],
      const Color(0xFFDAD7CB),
    );

    // Tiny wall light and exterior details.
    canvas.drawLine(
      const Offset(277, 153),
      const Offset(289, 147),
      Paint()
        ..color = const Color(0xFFB8B8AA)
        ..strokeWidth = 2,
    );
    canvas.drawCircle(
      const Offset(283, 157),
      4,
      Paint()..color = const Color(0xFFFFD58B),
    );
    canvas.drawLine(
      const Offset(89, 175),
      const Offset(193, 226),
      Paint()
        ..color = const Color(0xFFBFC0B4)
        ..strokeWidth = 1,
    );

    // Rounded garden shrubs add depth without competing with the hotspots.
    void shrub(Offset center, double radius, Color color) {
      canvas.drawCircle(
        center.translate(1, 4),
        radius,
        Paint()..color = const Color(0x203D5145),
      );
      canvas.drawCircle(center, radius, Paint()..color = color);
      canvas.drawCircle(
        center.translate(-radius * .28, -radius * .3),
        radius * .42,
        Paint()..color = const Color(0x407FA987),
      );
    }

    shrub(const Offset(76, 182), 13, const Color(0xFF78A987));
    shrub(const Offset(91, 187), 10, const Color(0xFF679778));
    shrub(const Offset(303, 177), 12, const Color(0xFF78A987));
    shrub(const Offset(319, 171), 10, const Color(0xFF679778));
    shrub(const Offset(112, 199), 7, const Color(0xFF91B98E));
    shrub(const Offset(291, 193), 7, const Color(0xFF91B98E));

    // Soft garden highlights.
    for (final point in const [
      Offset(62, 208),
      Offset(104, 214),
      Offset(274, 208),
      Offset(334, 196),
    ]) {
      canvas.drawCircle(
        point,
        1.4,
        Paint()..color = const Color(0xFFFFF8D8),
      );
    }

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant HousePainter oldDelegate) => false;
}
