<?php
declare(strict_types=1);
namespace Frost;

/**
 * A small styled .xlsx writer: right-to-left sheets, frozen table headers, filters and one kind of
 * line chart. Stored (uncompressed) ZIP, so no extension is required.
 *
 * A sheet is ['rows' => [[cell, ...], ...], 'widths' => [..], 'header' => row number of the table
 * header (1-based), 'filter' => bool, 'chart' => [...]]. A cell is a value or [value, style name].
 */
final class Xlsx
{
    /** Position in this list is the cellXfs index: [numFmtId, fontId, fillId, borderId, alignment]. */
    private const STYLES = [
        'plain' => [0, 0, 0, 0, ''], 'title' => [0, 1, 0, 0, ''], 'head' => [0, 2, 2, 1, 'center'],
        'text' => [0, 0, 0, 1, 'center'], 'num' => [2, 0, 0, 1, 'center'], 'int' => [1, 0, 0, 1, 'center'],
        'kwh' => [165, 0, 0, 1, 'center'], 'pct' => [166, 0, 0, 1, 'center'],
        'hot' => [2, 0, 3, 1, 'center'], 'cold' => [2, 0, 4, 1, 'center'], 'label' => [0, 3, 5, 1, 'right'],
        'time' => [164, 0, 0, 1, 'center'], 'note' => [0, 4, 0, 0, ''], 'wrap' => [0, 0, 0, 1, 'wrap'],
    ];
    private const NS = 'http://schemas.openxmlformats.org';
    private const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

    /** @param array<string,array> $sheets */
    public static function build(array $sheets): string
    {
        $ns = self::NS; $head = self::HEAD;
        $types = $list = $rels = $names = '';
        $files = [];
        $n = $charts = 0;
        foreach ($sheets as $name => $sheet) {
            $n++;
            $drawing = '';
            if (isset($sheet['chart'])) {
                $charts++;
                $drawing = '<drawing r:id="rId1"/>';
                $files["xl/worksheets/_rels/sheet$n.xml.rels"] = self::rels("$ns/officeDocument/2006/relationships/drawing", "../drawings/drawing$charts.xml");
                $files["xl/drawings/drawing$charts.xml"] = self::drawing();
                $files["xl/drawings/_rels/drawing$charts.xml.rels"] = self::rels("$ns/officeDocument/2006/relationships/chart", "../charts/chart$charts.xml");
                $files["xl/charts/chart$charts.xml"] = self::chart($sheet['chart']);
                $types .= "<Override PartName=\"/xl/drawings/drawing$charts.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.drawing+xml\"/>"
                    . "<Override PartName=\"/xl/charts/chart$charts.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.drawingml.chart+xml\"/>";
            }
            $files["xl/worksheets/sheet$n.xml"] = self::sheet($sheet, $drawing);
            $types .= "<Override PartName=\"/xl/worksheets/sheet$n.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>";
            $list .= '<sheet name="' . self::esc((string) $name) . "\" sheetId=\"$n\" r:id=\"rId$n\"/>";
            $rels .= "<Relationship Id=\"rId$n\" Type=\"$ns/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet$n.xml\"/>";
            if (!empty($sheet['filter']) && count($sheet['rows']) >= $sheet['header']) {
                $ref = self::area($sheet);
                [$a, $b] = array_map(fn ($c) => preg_replace('/([A-Z]+)(\d+)/', '\$$1\$$2', $c), explode(':', $ref));
                $names .= '<definedName name="_xlnm._FilterDatabase" localSheetId="' . ($n - 1) . "\" hidden=\"1\">'" . self::esc((string) $name) . "'!$a:$b</definedName>";
            }
        }
        $style = $n + 1;
        $rels .= "<Relationship Id=\"rId$style\" Type=\"$ns/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/>";
        $files['xl/styles.xml'] = self::styles();
        $files['[Content_Types].xml'] = "$head<Types xmlns=\"$ns/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>$types</Types>";
        $files['_rels/.rels'] = self::rels("$ns/officeDocument/2006/relationships/officeDocument", 'xl/workbook.xml');
        $files['xl/workbook.xml'] = "$head<workbook xmlns=\"$ns/spreadsheetml/2006/main\" xmlns:r=\"$ns/officeDocument/2006/relationships\"><sheets>$list</sheets>"
            . ($names === '' ? '' : "<definedNames>$names</definedNames>") . '</workbook>';
        $files['xl/_rels/workbook.xml.rels'] = "$head<Relationships xmlns=\"$ns/package/2006/relationships\">$rels</Relationships>";
        return self::zip($files);
    }

    /** 0 → A, 26 → AA. */
    public static function column(int $i): string
    {
        $name = '';
        for ($i++; $i > 0; $i = intdiv($i - 1, 26)) $name = chr(65 + ($i - 1) % 26) . $name;
        return $name;
    }

    private static function esc(string $v): string
    {
        // Control characters are not allowed in XML at all, not even escaped.
        $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $v);
        return htmlspecialchars($v, ENT_XML1 | ENT_QUOTES | ENT_SUBSTITUTE);
    }

    private static function rels(string $type, string $target): string
    {
        return self::HEAD . '<Relationships xmlns="' . self::NS . "/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"$type\" Target=\"$target\"/></Relationships>";
    }

    private static function area(array $sheet): string
    {
        $width = count($sheet['rows'][$sheet['header'] - 1]);
        return 'A' . $sheet['header'] . ':' . self::column($width - 1) . count($sheet['rows']);
    }

    private static function sheet(array $sheet, string $drawing): string
    {
        $index = array_flip(array_keys(self::STYLES));
        $data = '';
        foreach ($sheet['rows'] as $r => $row) {
            $data .= '<row r="' . ($r + 1) . '">';
            foreach (array_values($row) as $c => $cell) {
                [$v, $style] = is_array($cell) ? $cell : [$cell, 'plain'];
                $attr = 'r="' . self::column($c) . ($r + 1) . '"' . ($style === 'plain' ? '' : ' s="' . $index[$style] . '"');
                $data .= match (true) {
                    $v === null => "<c $attr/>",
                    is_int($v), is_float($v) => "<c $attr><v>$v</v></c>",
                    // Inline strings are never evaluated, so user text cannot become a formula.
                    default => "<c $attr t=\"inlineStr\"><is><t xml:space=\"preserve\">" . self::esc((string) $v) . '</t></is></c>',
                };
            }
            $data .= '</row>';
        }
        $header = $sheet['header'] ?? 0;
        $pane = $header
            ? "<pane ySplit=\"$header\" topLeftCell=\"A" . ($header + 1) . '" activePane="bottomLeft" state="frozen"/>' : '';
        $cols = '';
        foreach ($sheet['widths'] ?? [] as $i => $w) {
            $k = $i + 1;
            $cols .= "<col min=\"$k\" max=\"$k\" width=\"$w\" customWidth=\"1\"/>";
        }
        $filter = !empty($sheet['filter']) && count($sheet['rows']) >= $header ? '<autoFilter ref="' . self::area($sheet) . '"/>' : '';
        return self::HEAD . '<worksheet xmlns="' . self::NS . '/spreadsheetml/2006/main" xmlns:r="' . self::NS . '/officeDocument/2006/relationships">'
            . '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
            . "<sheetViews><sheetView workbookViewId=\"0\" rightToLeft=\"1\">$pane</sheetView></sheetViews>"
            . '<sheetFormatPr defaultRowHeight="18"/>' . ($cols === '' ? '' : "<cols>$cols</cols>")
            . "<sheetData>$data</sheetData>$filter"
            . '<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>'
            . '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'
            . "$drawing</worksheet>";
    }

    private static function styles(): string
    {
        $font = fn (int $size, string $color, string $extra = '') => "<font>$extra<sz val=\"$size\"/><color rgb=\"$color\"/><name val=\"Tahoma\"/></font>";
        $fill = fn (string $color) => "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"$color\"/><bgColor indexed=\"64\"/></patternFill></fill>";
        $side = fn (string $s) => "<$s style=\"thin\"><color rgb=\"FFC9D8E4\"/></$s>";
        $xfs = '';
        foreach (self::STYLES as [$format, $f, $bg, $border, $align]) {
            $alignment = match ($align) {
                '' => '', 'wrap' => '<alignment horizontal="right" vertical="top" wrapText="1" readingOrder="2"/>',
                default => "<alignment horizontal=\"$align\" vertical=\"center\"/>",
            };
            $xfs .= "<xf numFmtId=\"$format\" fontId=\"$f\" fillId=\"$bg\" borderId=\"$border\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\">$alignment</xf>";
        }
        return self::HEAD . '<styleSheet xmlns="' . self::NS . '/spreadsheetml/2006/main">'
            . '<numFmts count="3"><numFmt numFmtId="164" formatCode="yyyy\-mm\-dd\ hh:mm"/><numFmt numFmtId="165" formatCode="0.000"/><numFmt numFmtId="166" formatCode="0.0"/></numFmts>'
            . '<fonts count="5">' . $font(10, 'FF19334B') . $font(15, 'FF0B5F7A', '<b/>') . $font(10, 'FFFFFFFF', '<b/>') . $font(10, 'FF19334B', '<b/>') . $font(9, 'FF6B7F90', '<i/>') . '</fonts>'
            . '<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
            . $fill('FF12708C') . $fill('FFFBD5D2') . $fill('FFD5E6FB') . $fill('FFEAF4F9') . '</fills>'
            . '<borders count="2"><border/><border>' . $side('left') . $side('right') . $side('top') . $side('bottom') . '</border></borders>'
            . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            . '<cellXfs count="' . count(self::STYLES) . "\">$xfs</cellXfs>"
            . '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    }

    private static function drawing(): string
    {
        return self::HEAD . '<xdr:wsDr xmlns:xdr="' . self::NS . '/drawingml/2006/spreadsheetDrawing" xmlns:a="' . self::NS . '/drawingml/2006/main" xmlns:r="' . self::NS . '/officeDocument/2006/relationships" xmlns:c="' . self::NS . '/drawingml/2006/chart">'
            . '<xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>'
            . '<xdr:to><xdr:col>16</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>26</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>'
            . '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Temperature"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>'
            . '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' . self::NS . '/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame>'
            . '<xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>';
    }

    /** @param array{title:string,sheet:string,first:int,last:int,category:int,series:list<array{0:int,1:string,2:string}>} $chart */
    private static function chart(array $chart): string
    {
        $range = fn (int $col) => "'" . self::esc($chart['sheet']) . "'!\$" . self::column($col) . '$' . $chart['first']
            . ':$' . self::column($col) . '$' . $chart['last'];
        $series = '';
        foreach ($chart['series'] as $i => [$col, $label, $color]) {
            $series .= "<c:ser><c:idx val=\"$i\"/><c:order val=\"$i\"/><c:tx><c:v>" . self::esc($label) . '</c:v></c:tx>'
                . "<c:spPr><a:ln w=\"22225\"><a:solidFill><a:srgbClr val=\"$color\"/></a:solidFill>" . (in_array($col, $chart['dashed'] ?? [], true) ? '<a:prstDash val="dash"/>' : '') . "</a:ln></c:spPr><c:marker><c:symbol val=\"none\"/></c:marker>"
                . '<c:cat><c:strRef><c:f>' . $range($chart['category']) . '</c:f></c:strRef></c:cat>'
                . '<c:val><c:numRef><c:f>' . $range($col) . '</c:f></c:numRef></c:val><c:smooth val="0"/></c:ser>';
        }
        $axis = fn (string $tag, int $id, int $cross, string $pos, string $extra) => "<c:$tag><c:axId val=\"$id\"/><c:scaling><c:orientation val=\"minMax\"/></c:scaling><c:delete val=\"0\"/><c:axPos val=\"$pos\"/>"
            . ($tag === 'valAx' ? '<c:majorGridlines/><c:numFmt formatCode="0.0" sourceLinked="0"/>' : '')
            . "<c:tickLblPos val=\"low\"/><c:crossAx val=\"$cross\"/><c:crosses val=\"" . ($tag === 'catAx' ? 'min' : 'autoZero') . "\"/>$extra</c:$tag>";
        return self::HEAD . '<c:chartSpace xmlns:c="' . self::NS . '/drawingml/2006/chart" xmlns:a="' . self::NS . '/drawingml/2006/main">'
            . '<c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr rtl="1"><a:defRPr sz="1300" b="1"/></a:pPr><a:r><a:rPr lang="fa-IR" sz="1300" b="1"/><a:t>' . self::esc($chart['title']) . '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>'
            . '<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' . $series
            . '<c:marker val="1"/><c:axId val="1"/><c:axId val="2"/></c:lineChart>'
            . $axis('catAx', 1, 2, 'b', '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>')
            . $axis('valAx', 2, 1, 'l', '<c:crossBetween val="between"/>')
            . '</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>';
    }

    private static function zip(array $files): string
    {
        $body = $index = '';
        foreach ($files as $name => $content) {
            $offset = strlen($body);
            // version, flags, method (stored), time, date (1980-01-01), crc, sizes, name length, extra
            $meta = pack('vvvvvVVVvv', 20, 0x0800, 0, 0, 0x21, crc32($content), strlen($content), strlen($content), strlen($name), 0);
            $body .= "PK\x03\x04" . $meta . $name . $content;
            $index .= "PK\x01\x02" . pack('v', 20) . $meta . pack('vvvVV', 0, 0, 0, 0, $offset) . $name;
        }
        return $body . $index . "PK\x05\x06" . pack('vvvvVVv', 0, 0, count($files), count($files), strlen($index), strlen($body), 0);
    }
}
