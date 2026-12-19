import 'package:flutter/material.dart';

class HistoryLinePainter extends CustomPainter {
  const HistoryLinePainter({required this.values, this.color = const Color(0xFFC98236)});
  final List<num> values;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    if (values.length < 2) return;
    final minValue = values.reduce((a, b) => a < b ? a : b).toDouble();
    final maxValue = values.reduce((a, b) => a > b ? a : b).toDouble();
    final range = maxValue - minValue == 0 ? 1.0 : maxValue - minValue;
    final path = Path();
    final area = Path();
    for (var index = 0; index < values.length; index++) {
      final x = index / (values.length - 1) * size.width;
      final y = 8 + (1 - (values[index].toDouble() - minValue) / range) * (size.height - 20);
      if (index == 0) {
        path.moveTo(x, y);
        area.moveTo(x, size.height);
        area.lineTo(x, y);
      } else {
        path.lineTo(x, y);
        area.lineTo(x, y);
      }
    }
    area.lineTo(size.width, size.height);
    area.close();
    canvas.drawPath(area, Paint()..color = color.withOpacity(.12));
    canvas.drawPath(path, Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round);
    final lastX = size.width;
    final lastY = 8 + (1 - (values.last.toDouble() - minValue) / range) * (size.height - 20);
    canvas.drawCircle(Offset(lastX - 2, lastY), 3.5, Paint()..color = color);
  }

  @override
  bool shouldRepaint(covariant HistoryLinePainter oldDelegate) => values != oldDelegate.values || color != oldDelegate.color;
}

class SolarBarsPainter extends CustomPainter {
  const SolarBarsPainter({required this.values});
  final List<num> values;

  @override
  void paint(Canvas canvas, Size size) {
    if (values.isEmpty) return;
    final maxValue = values.reduce((a, b) => a > b ? a : b).toDouble();
    final slot = size.width / values.length;
    final labels = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
    for (var index = 0; index < values.length; index++) {
      final height = maxValue == 0 ? 0.0 : values[index].toDouble() / maxValue * (size.height - 28);
      final rect = Rect.fromLTWH(index * slot + slot * .22, size.height - 22 - height, slot * .56, height);
      canvas.drawRRect(
        RRect.fromRectAndRadius(rect, const Radius.circular(6)),
        Paint()..color = index == values.length - 1 ? const Color(0xFFC98236) : const Color(0xFF8BA99A),
      );
      final label = TextPainter(
        text: TextSpan(text: labels[index % labels.length], style: const TextStyle(color: Color(0xFF71817A), fontSize: 10)),
        textDirection: TextDirection.ltr,
      )..layout();
      label.paint(canvas, Offset(index * slot + (slot - label.width) / 2, size.height - 15));
    }
  }

  @override
  bool shouldRepaint(covariant SolarBarsPainter oldDelegate) => values != oldDelegate.values;
}
