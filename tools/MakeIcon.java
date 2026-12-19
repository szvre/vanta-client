import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.io.*;
import javax.imageio.ImageIO;

/** Draws the Vanta mark (two converging V strokes on a dark rounded tile) into PNG + ICO. */
public class MakeIcon {
    static BufferedImage draw(int s) {
        BufferedImage img = new BufferedImage(s, s, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
        float r = s * 0.22f;
        g.setPaint(new GradientPaint(0, 0, new Color(0x1c1c22), 0, s, new Color(0x0a0a0c)));
        g.fill(new RoundRectangle2D.Float(0, 0, s, s, r * 2, r * 2));
        g.setPaint(new Color(255, 255, 255, 18));
        g.setStroke(new BasicStroke(Math.max(1f, s / 128f)));
        g.draw(new RoundRectangle2D.Float(0.5f, 0.5f, s - 1, s - 1, r * 2, r * 2));
        float k = s / 32f;
        Path2D outer = new Path2D.Float();
        outer.moveTo(6.5 * k, 8 * k); outer.lineTo(16 * k, 25 * k); outer.lineTo(25.5 * k, 8 * k);
        g.setPaint(new GradientPaint(0, 6 * k, new Color(0x9aa6ff), s, 26 * k, new Color(0x6a78f0)));
        g.setStroke(new BasicStroke(3.2f * k, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        g.draw(outer);
        Path2D inner = new Path2D.Float();
        inner.moveTo(11.6 * k, 8 * k); inner.lineTo(16 * k, 15.8 * k); inner.lineTo(20.4 * k, 8 * k);
        g.setPaint(new Color(0xececf1));
        g.setStroke(new BasicStroke(2.1f * k, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        g.draw(inner);
        g.dispose();
        return img;
    }
    public static void main(String[] a) throws Exception {
        File dir = new File(a[0]);
        ImageIO.write(draw(512), "png", new File(dir, "icon.png"));
        int[] sizes = {256, 64, 48, 32, 24, 16};
        byte[][] pngs = new byte[sizes.length][];
        for (int i = 0; i < sizes.length; i++) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            ImageIO.write(draw(sizes[i]), "png", b);
            pngs[i] = b.toByteArray();
        }
        try (DataOutputStream o = new DataOutputStream(new FileOutputStream(new File(dir, "icon.ico")))) {
            o.write(le16(0)); o.write(le16(1)); o.write(le16(sizes.length));
            int off = 6 + 16 * sizes.length;
            for (int i = 0; i < sizes.length; i++) {
                o.writeByte(sizes[i] >= 256 ? 0 : sizes[i]); o.writeByte(sizes[i] >= 256 ? 0 : sizes[i]);
                o.writeByte(0); o.writeByte(0); o.write(le16(1)); o.write(le16(32));
                o.write(le32(pngs[i].length)); o.write(le32(off)); off += pngs[i].length;
            }
            for (byte[] p : pngs) o.write(p);
        }
    }
    static byte[] le16(int v) { return new byte[]{(byte) v, (byte) (v >> 8)}; }
    static byte[] le32(int v) { return new byte[]{(byte) v, (byte) (v >> 8), (byte) (v >> 16), (byte) (v >> 24)}; }
}
