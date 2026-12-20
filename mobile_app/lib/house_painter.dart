import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Native isometric maquette used by the Flutter companion.
/// It is intentionally a lightweight rendering, not a claim of a WebGL scene.
class HousePainter extends CustomPainter {
  const HousePainter({
    this.showRoof = true,
    this.selectedRoom = 'salon',
    this.doorOpen = false,
    this.lightOn = false,
  });

  final bool showRoof;
  final String selectedRoom;
  final bool doorOpen;
  final bool lightOn;

  @override
  void paint(Canvas canvas, Size size) {
    final background = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [Color(0xFFF5F8F3), Color(0xFFDDE9E1)],
      ).createShader(Offset.zero & size);
    canvas.drawRect(Offset.zero & size, background);

    final scale = math.min(size.width / 390, size.height / 300).toDouble();
    canvas.save();
    canvas.translate((size.width - 390 * scale) / 2, (size.height - 300 * scale) / 2);
    canvas.scale(scale);

    Path polygon(List<Offset> points) => Path()..addPolygon(points, true);
    void face(List<Offset> points, Color color, {Color? edge, double width = 1}) {
      canvas.drawPath(polygon(points), Paint()..color = color);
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
    void line(Offset a, Offset b, Color color, [double width = 1]) {
      canvas.drawLine(a, b, Paint()..color = color..strokeWidth = width);
    }

    // Garden and soft shadows.
    canvas.drawOval(
      const Rect.fromLTWH(40, 142, 315, 91),
      Paint()..color = const Color(0xFFB9D2B9),
    );
    canvas.drawOval(
      const Rect.fromLTWH(70, 176, 255, 42),
      Paint()..color = const Color(0x18263F35),
    );
    for (final stone in [
      const Rect.fromLTWH(145, 219, 38, 10),
      const Rect.fromLTWH(157, 207, 34, 9),
      const Rect.fromLTWH(169, 195, 30, 8),
    ]) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(stone, const Radius.circular(5)),
        Paint()..color = const Color(0xFFE7E6DB),
      );
    }

    // House shell.
    face(const [Offset(83, 128), Offset(193, 181), Offset(193, 224), Offset(83, 169)], const Color(0xFFE9E3D8), edge: const Color(0xFFD2CEC3));
    face(const [Offset(193, 181), Offset(309, 127), Offset(309, 170), Offset(193, 224)], const Color(0xFFF7F3E9), edge: const Color(0xFFD8D4C9));
    face(const [Offset(79, 169), Offset(193, 224), Offset(193, 232), Offset(79, 177)], const Color(0xFFC9C8BC));
    face(const [Offset(193, 224), Offset(309, 170), Offset(309, 178), Offset(193, 232)], const Color(0xFFDFDCD1));

    if (!showRoof) {
      _paintInterior(canvas, face, line, selectedRoom);
    } else {
      _paintRoof(canvas, face, line);
    }

    // Windows and entrance remain readable in both views.
    face(const [Offset(103, 143), Offset(135, 159), Offset(135, 183), Offset(103, 167)], lightOn ? const Color(0xFFE7BD78) : const Color(0xFF59747A), edge: const Color(0xFFC5C9BF), width: 2);
    face(const [Offset(108, 147), Offset(130, 158), Offset(130, 177), Offset(108, 166)], lightOn ? const Color(0xFFFFE2A3) : const Color(0xFFA8CDD0));
    line(const Offset(119, 152), const Offset(119, 172), const Color(0xFF68868A), 1.5);
    face(const [Offset(225, 160), Offset(256, 146), Offset(256, 170), Offset(225, 184)], const Color(0xFF607C7F), edge: const Color(0xFFD5D2C7), width: 2);
    face(const [Offset(230, 162), Offset(251, 153), Offset(251, 167), Offset(230, 177)], const Color(0xFF9DC5C8));

    final doorPoints = doorOpen
        ? const [Offset(160, 174), Offset(177, 181), Offset(163, 211), Offset(148, 203)]
        : const [Offset(160, 174), Offset(182, 185), Offset(182, 215), Offset(160, 204)];
    face(doorPoints, const Color(0xFF9A7650), edge: const Color(0xFFCECABE), width: 2);
    canvas.drawCircle(const Offset(175, 197), 1.5, Paint()..color = const Color(0xFFFFD27B));

    // A few planting details give the native maquette the same outdoor context.
    for (final item in [
      (const Offset(76, 182), 13.0, const Color(0xFF78A987)),
      (const Offset(303, 177), 12.0, const Color(0xFF78A987)),
      (const Offset(319, 171), 9.0, const Color(0xFF679778)),
      (const Offset(112, 199), 7.0, const Color(0xFF91B98E)),
    ]) {
      canvas.drawCircle(item.$1.translate(1, 4), item.$2, Paint()..color = const Color(0x203D5145));
      canvas.drawCircle(item.$1, item.$2, Paint()..color = item.$3);
    }
    canvas.restore();
  }

  void _paintRoof(
    Canvas canvas,
    void Function(List<Offset>, Color, {Color? edge, double width}) face,
    void Function(Offset, Offset, Color, [double]) line,
  ) {
    face(const [Offset(61, 128), Offset(187, 61), Offset(212, 74), Offset(86, 145)], const Color(0xFF53615E), edge: const Color(0xFF43534F), width: 1.4);
    face(const [Offset(187, 61), Offset(331, 128), Offset(309, 143), Offset(212, 91)], const Color(0xFF65716B), edge: const Color(0xFF43534F), width: 1.4);
    face(const [Offset(86, 145), Offset(212, 74), Offset(212, 83), Offset(89, 153)], const Color(0xFFB9C1BA));
    face(const [Offset(212, 83), Offset(309, 135), Offset(309, 143), Offset(212, 91)], const Color(0xFFD0D2C9));
    line(const Offset(187, 61), const Offset(212, 74), const Color(0xFFBFC4BC), 2);

    // Six photovoltaic panels, drawn as individual cells rather than a flat image.
    for (final row in [0, 1]) {
      for (final column in [0, 1, 2]) {
        final x = 207.0 + column * 30.0;
        final y = 91.0 + row * 20.0 + column * 12.0;
        face([
          Offset(x, y),
          Offset(x + 30.0, y + 12.0),
          Offset(x + 20.0, y + 32.0),
          Offset(x - 10.0, y + 20.0),
        ], const Color(0xFF173B52), edge: const Color(0xFFA9B8B5), width: 1.2);
        line(Offset(x + 8, y + 6), Offset(x + 22, y + 13), const Color(0xFF6E9AAD));
        line(Offset(x + 2, y + 14), Offset(x + 25, y + 21), const Color(0xFF6E9AAD));
      }
    }
  }

  void _paintInterior(
    Canvas canvas,
    void Function(List<Offset>, Color, {Color? edge, double width}) face,
    void Function(Offset, Offset, Color, [double]) line,
    String selectedRoom,
  ) {
    face(const [Offset(83, 145), Offset(193, 198), Offset(309, 144), Offset(193, 91)], const Color(0xFFE7D7BE), edge: const Color(0xFFC7B79D));
    face(const [Offset(193, 198), Offset(309, 144), Offset(309, 169), Offset(193, 223)], const Color(0xFFE9ECE7));
    // Room partitions and simple furniture make the cutaway useful on a phone.
    line(const Offset(193, 102), const Offset(193, 215), const Color(0xFF8B9B91), 3);
    line(const Offset(193, 151), const Offset(275, 116), const Color(0xFF8B9B91), 3);
    line(const Offset(193, 178), const Offset(265, 145), const Color(0xFF8B9B91), 3);
    face(const [Offset(112, 158), Offset(157, 181), Offset(157, 194), Offset(112, 171)], const Color(0xFFB4B2A7));
    face(const [Offset(122, 185), Offset(158, 202), Offset(158, 211), Offset(122, 194)], const Color(0xFFC5AA86));
    face(const [Offset(222, 157), Offset(263, 137), Offset(263, 148), Offset(222, 168)], const Color(0xFFD0B38C));
    face(const [Offset(235, 183), Offset(273, 164), Offset(273, 177), Offset(235, 196)], const Color(0xFFF5F7F4));
    const highlight = Color(0x33E7BD78);
    if (selectedRoom == 'salon') {
      face(const [Offset(99, 145), Offset(184, 187), Offset(184, 211), Offset(99, 169)], highlight);
    } else if (selectedRoom == 'cuisine') {
      face(const [Offset(202, 133), Offset(294, 91), Offset(294, 112), Offset(202, 154)], highlight);
    } else if (selectedRoom == 'salleDeBain') {
      face(const [Offset(216, 184), Offset(300, 145), Offset(300, 166), Offset(216, 205)], highlight);
    } else if (selectedRoom == 'entree') {
      face(const [Offset(157, 190), Offset(207, 215), Offset(207, 229), Offset(157, 204)], highlight);
    } else if (selectedRoom == 'chambre') {
      face(const [Offset(99, 128), Offset(184, 169), Offset(184, 190), Offset(99, 149)], highlight);
    } else if (selectedRoom == 'bureau') {
      face(const [Offset(99, 169), Offset(184, 211), Offset(184, 229), Offset(99, 187)], highlight);
    } else if (selectedRoom == 'gite') {
      face(const [Offset(202, 105), Offset(294, 64), Offset(294, 85), Offset(202, 126)], highlight);
    } else if (selectedRoom == 'garage') {
      face(const [Offset(230, 150), Offset(300, 112), Offset(300, 133), Offset(230, 171)], highlight);
    } else if (selectedRoom == 'jardin') {
      canvas.drawOval(
        const Rect.fromLTWH(55, 225, 120, 35),
        Paint()..color = highlight,
      );
    } else if (selectedRoom == 'piscine') {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          const Rect.fromLTWH(220, 225, 70, 35),
          const Radius.circular(12),
        ),
        Paint()..color = highlight,
      );
    }
  }

  @override
  bool shouldRepaint(covariant HousePainter oldDelegate) =>
      showRoof != oldDelegate.showRoof ||
      selectedRoom != oldDelegate.selectedRoom ||
      doorOpen != oldDelegate.doorOpen ||
      lightOn != oldDelegate.lightOn;
}
