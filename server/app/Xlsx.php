<?php
declare(strict_types=1);
namespace Frost;

/** A minimal .xlsx writer. Stored (uncompressed) ZIP, so no extension is required. */
final class Xlsx
{
    /** @param array<string,list<list<int|float|string|null>>> $sheets */
    public static function build(array $sheets): string
    {
        $ns = 'http://schemas.openxmlformats.org';
        $head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
        $types = $list = $rels = '';
        $files = [];
        $n = 0;
        foreach ($sheets as $name => $rows) {
            $n++;
            $data = '';
            foreach ($rows as $row) {
                $data .= '<row>';
                foreach ($row as $v) {
                    $data .= match (true) {
                        $v === null => '<c/>',
                        is_int($v), is_float($v) => "<c><v>$v</v></c>",
                        default => '<c t="inlineStr"><is><t>' . htmlspecialchars((string) $v, ENT_XML1 | ENT_QUOTES) . '</t></is></c>',
                    };
                }
                $data .= '</row>';
            }
            $files["xl/worksheets/sheet$n.xml"] = "$head<worksheet xmlns=\"$ns/spreadsheetml/2006/main\"><sheetData>$data</sheetData></worksheet>";
            $types .= "<Override PartName=\"/xl/worksheets/sheet$n.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>";
            $list .= '<sheet name="' . htmlspecialchars((string) $name, ENT_XML1 | ENT_QUOTES) . "\" sheetId=\"$n\" r:id=\"rId$n\"/>";
            $rels .= "<Relationship Id=\"rId$n\" Type=\"$ns/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet$n.xml\"/>";
        }
        $files['[Content_Types].xml'] = "$head<Types xmlns=\"$ns/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>$types</Types>";
        $files['_rels/.rels'] = "$head<Relationships xmlns=\"$ns/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"$ns/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>";
        $files['xl/workbook.xml'] = "$head<workbook xmlns=\"$ns/spreadsheetml/2006/main\" xmlns:r=\"$ns/officeDocument/2006/relationships\"><sheets>$list</sheets></workbook>";
        $files['xl/_rels/workbook.xml.rels'] = "$head<Relationships xmlns=\"$ns/package/2006/relationships\">$rels</Relationships>";
        return self::zip($files);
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
