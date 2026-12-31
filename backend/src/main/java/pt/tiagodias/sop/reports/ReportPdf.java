package pt.tiagodias.sop.reports;

import java.io.*;
import org.apache.pdfbox.cos.*;
import org.apache.pdfbox.pdmodel.common.function.PDFunctionType2;
import org.apache.pdfbox.pdmodel.graphics.color.PDDeviceRGB;
import org.apache.pdfbox.pdmodel.graphics.shading.PDShadingType2;
import java.util.*;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.*;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;

/** A4 layout, measured in points from the top left. One instance per export. */
final class ReportPdf implements AutoCloseable {
    static final int INK=0x203935, GREEN=0x136b62, CLAY=0xae5434, BLUE=0x566b83,
            MUTED=0x526962, PALE=0xe3eee9, SAND=0xf7f6f0, WHITE=0xffffff, DARK=0x153f3b;
    static final int LEFT=40, WIDTH=515, END=555, BOTTOM=772;
    private static final float HEIGHT=PDRectangle.A4.getHeight();
    private final PDDocument doc=new PDDocument();
    private final PDType0Font normal, bold;
    private final PDImageXObject wordmark;
    private final String name, stamp;
    private PDPageContentStream out;
    private int y;

    ReportPdf(String name,String stamp) throws IOException {
        this.name=name;
        this.stamp=stamp;
        try(var stream=getClass().getResourceAsStream("/reports/atlas.png")) {
            wordmark=PDImageXObject.createFromByteArray(doc,Objects.requireNonNull(stream).readAllBytes(),"Atlas");
        }
        normal=font("Regular");
        bold=font("Bold");
        doc.getDocumentInformation().setTitle(name);
        doc.getDocumentInformation().setAuthor("Atlas");
        doc.getDocumentCatalog().setLanguage("pt-PT");
        page();
    }

    private PDType0Font font(String weight) throws IOException {
        try(var stream=getClass().getResourceAsStream("/reports/DMSans-"+weight+".ttf")) {
            return PDType0Font.load(doc,Objects.requireNonNull(stream));
        }
    }

    private void page() throws IOException {
        if(out!=null) out.close();
        var page=new PDPage(PDRectangle.A4);
        doc.addPage(page);
        out=new PDPageContentStream(doc,page);
        out.drawImage(wordmark,LEFT,HEIGHT-54,60,25);
        right(name,END,46,10,true,GREEN);
        line(LEFT,64,END,64,PALE,1);
        y=86;
    }

    private void fill(int rgb) throws IOException {
        out.setNonStrokingColor((rgb>>16)/255f,((rgb>>8)&255)/255f,(rgb&255)/255f);
    }
    void box(float x,float top,float width,float height,int color) throws IOException {
        fill(color);
        out.addRect(x,HEIGHT-top-height,width,height);
        out.fill();
    }
    void line(float x,float top,float end,float bottom,int color,float width) throws IOException {
        out.setStrokingColor((color>>16)/255f,((color>>8)&255)/255f,(color&255)/255f);
        out.setLineWidth(width);
        out.moveTo(x,HEIGHT-top);
        out.lineTo(end,HEIGHT-bottom);
        out.stroke();
    }
    void centered(String label,float x,float baseline,int size) throws IOException {
        text(label,x-width(label,size,false)/2,baseline,size,false,MUTED);
    }

    private void stroke(int color,float thickness,boolean dashed) throws IOException {
        out.setStrokingColor((color>>16)/255f,((color>>8)&255)/255f,(color&255)/255f);
        out.setLineWidth(thickness);
        out.setLineCapStyle(1);
        out.setLineDashPattern(dashed?new float[]{4,4}:new float[0],0);
    }

    void marker(float x,float top,int series,int color) throws IOException {
        float y=HEIGHT-top, r=3.1f, k=r*.552285f;
        out.saveGraphicsState();
        fill(series==0?WHITE:color);
        stroke(series==0?color:WHITE,1.1f,false);
        if(series==0) {
            out.moveTo(x-r,y);
            out.lineTo(x,y+r);
            out.lineTo(x+r,y);
            out.lineTo(x,y-r);
        } else if(series==1) {
            out.addRect(x-r,y-r,2*r,2*r);
        } else {
            out.moveTo(x+r,y);
            out.curveTo(x+r,y+k,x+k,y+r,x,y+r);
            out.curveTo(x-k,y+r,x-r,y+k,x-r,y);
            out.curveTo(x-r,y-k,x-k,y-r,x,y-r);
            out.curveTo(x+k,y-r,x+r,y-k,x+r,y);
        }
        out.closePath();
        out.fillAndStroke();
        out.restoreGraphicsState();
    }

    // Same monotone cubic interpolation as monthly-chart.mjs, reset at missing months.
    private void path(float x,float dx,List<Float> ys) throws IOException {
        int last=ys.size()-1;
        float[] slope=new float[ys.size()];
        slope[0]=ys.get(1)-ys.get(0);
        slope[last]=ys.get(last)-ys.get(last-1);
        for(int i=1;i<last;i++) {
            float a=ys.get(i)-ys.get(i-1), b=ys.get(i+1)-ys.get(i);
            slope[i]=a*b<=0?0:2*a*b/(a+b);
        }
        out.moveTo(x,HEIGHT-ys.get(0));
        for(int i=1;i<=last;i++) {
            float y=HEIGHT-ys.get(i);
            out.curveTo(x+dx/3,HEIGHT-ys.get(i-1)-slope[i-1]/3,
                x+2*dx/3,y+slope[i]/3,x+dx,y);
            x+=dx;
        }
    }

    void trace(float x,float dx,List<Float> ys,int color,boolean dashed,float thickness) throws IOException {
        out.saveGraphicsState();
        stroke(color,thickness,dashed);
        path(x,dx,ys);
        out.stroke();
        out.restoreGraphicsState();
    }

    private static COSArray numbers(float... values) {
        var array=new COSArray();
        for(float value:values) array.add(new COSFloat(value));
        return array;
    }

    void shade(float x,float dx,List<Float> ys,int color,int top,int bottom) throws IOException {
        out.saveGraphicsState();
        path(x,dx,ys);
        out.lineTo(x+dx*(ys.size()-1),HEIGHT-bottom);
        out.lineTo(x,HEIGHT-bottom);
        out.closePath();
        out.clip();
        var gradient=new PDShadingType2(new COSDictionary());
        gradient.setShadingType(2);
        gradient.setColorSpace(PDDeviceRGB.INSTANCE);
        gradient.setCoords(numbers(0,HEIGHT-top,0,HEIGHT-bottom));
        var function=new COSDictionary();
        function.setInt(COSName.FUNCTION_TYPE,2);
        function.setItem(COSName.DOMAIN,numbers(0,1));
        function.setItem(COSName.C0,numbers(.77f+.23f*(color>>16)/255,.77f+.23f*((color>>8)&255)/255,.77f+.23f*(color&255)/255));
        function.setItem(COSName.C1,numbers(1,1,1));
        function.setInt(COSName.N,1);
        gradient.setFunction(new PDFunctionType2(function));
        out.shadingFill(gradient);
        out.restoreGraphicsState();
    }

    private String clean(String s) {
        var result=new StringBuilder();
        s.codePoints().forEach(cp -> result.appendCodePoint(Character.isWhitespace(cp)||Character.isSpaceChar(cp)
                ? ' ' : normal.getCmapLookup().getGlyphId(cp)==0 ? '?' : cp));
        return result.toString();
    }
    private float width(String s,float size,boolean strong) throws IOException {
        return (strong?bold:normal).getStringWidth(s)*size/1000;
    }
    void text(String s,float x,float baseline,float size,boolean strong,int color) throws IOException {
        fill(color);
        out.beginText();
        out.setFont(strong?bold:normal,size);
        out.newLineAtOffset(x,HEIGHT-baseline);
        out.showText(clean(s));
        out.endText();
    }
    void right(String s,float x,float baseline,float size,boolean strong,int color) throws IOException {
        text(s,x-width(clean(s),size,strong),baseline,size,strong,color);
    }
    private List<String> wrap(String value,int max,int size,boolean strong) throws IOException {
        List<String> lines=new ArrayList<>();
        String rest=clean(value).strip();
        while(!rest.isEmpty()) {
            int end=0;
            float used=0;
            while(end<rest.length() && (used+=width(rest.substring(end,end+1),size,strong))<=max) end++;
            if(end<rest.length() && rest.lastIndexOf(' ',end)>0) end=rest.lastIndexOf(' ',end);
            end=Math.max(1,end);
            lines.add(rest.substring(0,end));
            rest=rest.substring(end).stripLeading();
        }
        return lines;
    }
    void room(int height) throws IOException {
        if(y+height>BOTTOM) page();
    }
    int reserve(int height) throws IOException {
        room(height);
        int start=y;
        y+=height;
        return start;
    }
    void banner(String title,String subtitle) throws IOException {
        int start=reserve(90);
        box(LEFT,start,WIDTH,78,DARK);
        text(title,58,start+33,21,true,WHITE);
        text(subtitle,58,start+58,10,false,0xf8d59f);
    }
    void heading(String title) throws IOException {
        room(75);
        text(title,LEFT,y+18,14,true,INK);
        y+=30;
    }
    void paragraph(String content) throws IOException {
        for(String row:wrap(content,WIDTH,10,false)) {
            room(15);
            text(row,LEFT,y+11,10,false,MUTED);
            y+=15;
        }
        y+=7;
    }
    void metrics(String... pairs) throws IOException {
        int start=reserve(65);
        int cell=WIDTH/(pairs.length/2);
        box(LEFT,start,WIDTH,54,SAND);
        for(int i=0;i<pairs.length;i+=2) {
            int x=LEFT+i/2*cell+9;
            text(pairs[i],x,start+17,9,false,MUTED);
            float size=Math.min(15,1000f*(cell-17)/Math.max(1,width(clean(pairs[i+1]),1000,true)));
            text(pairs[i+1],x,start+39,size,true,GREEN);
        }
    }
    void table(String title,String[] headers,int[] widths,List<String[]> rows) throws IOException {
        // Keep short monthly tables together when they fit on a fresh page.
        if(rows.size()<=12) room(54+rows.size()*21);
        boolean first=true;
        int n=0;
        for(var row:rows) {
            List<List<String>> cells=new ArrayList<>();
            int height=20;
            for(int i=0;i<row.length;i++) {
                var cell=wrap(row[i],widths[i]-12,10,i==0);
                cells.add(cell);
                height=Math.max(height,cell.size()*13+8);
            }
            if(first || y+height>BOTTOM) {
                room(54+height);
                heading(title+(first?"":" (continuação)"));
                first=false;
                box(LEFT,y,WIDTH,23,PALE);
                int x=LEFT;
                for(int i=0;i<headers.length;i++) {
                    if(i==0) text(headers[i],x+6,y+15,9,true,DARK);
                    else right(headers[i],x+widths[i]-6,y+15,9,true,DARK);
                    x+=widths[i];
                }
                y+=23;
            }
            if(n++%2==1) box(LEFT,y,WIDTH,height,SAND);
            int x=LEFT;
            for(int i=0;i<row.length;i++) {
                int baseline=y+14;
                for(String part:cells.get(i)) {
                    if(i==0) text(part,x+6,baseline,10,true,INK);
                    else right(part,x+widths[i]-6,baseline,10,false,INK);
                    baseline+=13;
                }
                x+=widths[i];
            }
            y+=height;
        }
        y+=12;
    }
    byte[] finish() throws IOException {
        out.close();
        out=null;
        int i=0;
        for(var page:doc.getPages()) {
            try(var footer=new PDPageContentStream(doc,page,PDPageContentStream.AppendMode.APPEND,true,true)) {
                out=footer;
                line(LEFT,790,END,790,PALE,1);
                text("Atlas   /   "+stamp,LEFT,809,9,false,MUTED);
                right("Página "+(++i)+" de "+doc.getNumberOfPages(),END,809,9,true,GREEN);
            } finally { out=null; }
        }
        var bytes=new ByteArrayOutputStream();
        doc.save(bytes);
        return bytes.toByteArray();
    }
    public void close() throws IOException {
        try { if(out!=null) out.close(); } finally { doc.close(); }
    }
}
