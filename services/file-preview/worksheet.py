import json
import sys
from xml.etree.ElementTree import iterparse


def q(prefix, name):
    namespaces = {
        "office": "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
        "table": "urn:oasis:names:tc:opendocument:xmlns:table:1.0",
        "style": "urn:oasis:names:tc:opendocument:xmlns:style:1.0",
        "text": "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
    }
    return f"{{{namespaces[prefix]}}}{name}"


TABLE = q("table", "table")
ROW = q("table", "table-row")
CELL = q("table", "table-cell")
COVERED = q("table", "covered-table-cell")
SPREADSHEET = q("office", "spreadsheet")
STYLE = q("style", "style")
TABLE_PROPERTIES = q("style", "table-properties")
PARAGRAPH = q("text", "p")
SPACE = q("text", "s")
TAB = q("text", "tab")
NEWLINE = q("text", "line-break")
MAX_ROWS = 1_048_576
MAX_COLUMNS = 16_384
MAX_SHEETS = 256
MAX_RECORDS = 120_000
MAX_TEXT = 4 * 1024 * 1024
MAX_CELL_TEXT = 2048


def repeated(element, attr, remaining):
    return max(0, min(remaining, int(element.get(q("table", attr), "1"))))


def rendered_text(node):
    if node.tag == SPACE:
        return " " * min(MAX_CELL_TEXT, int(node.get(q("text", "c"), "1")))
    if node.tag == TAB:
        return "\t"
    if node.tag == NEWLINE:
        return "\n"
    parts = [node.text or ""]
    for child in node:
        parts.extend([rendered_text(child), child.tail or ""])
    return "".join(parts)


def read_workbook(filename):
    stack = []
    sheets = []
    styles = set()
    visible = None
    table_depth = None
    row_index = 0
    remaining_records = MAX_RECORDS
    remaining_text = MAX_TEXT
    truncated = False
    for event, element in iterparse(filename, events=("start", "end")):
        if event == "start":
            if element.tag == TABLE and stack and stack[-1].tag == SPREADSHEET:
                table_depth = len(stack)
                row_index = 0
                if element.get(q("table", "style-name")) not in styles:
                    if len(sheets) >= MAX_SHEETS:
                        truncated = True
                        break
                    visible = {"name": element.get(q("table", "name"), ""), "rows": [], "rowCount": 0, "columnCount": 0}
                    sheets.append(visible)
            stack.append(element)
            continue

        stack.pop()
        if element.tag == STYLE and element.get(q("style", "family")) == "table":
            prop = element.find(TABLE_PROPERTIES)
            if prop is not None and prop.get(q("table", "display")) == "false":
                styles.add(element.get(q("style", "name")))

        if element.tag == ROW and table_depth is not None:
            if visible is not None and row_index < MAX_ROWS:
                run = repeated(element, "number-rows-repeated", MAX_ROWS - row_index)
                col = 0
                cells = []
                for cell in element:
                    if cell.tag not in (CELL, COVERED) or col >= MAX_COLUMNS:
                        continue
                    width = repeated(cell, "number-columns-repeated", MAX_COLUMNS - col)
                    paragraphs = cell.findall(PARAGRAPH)
                    text = "\n".join(map(rendered_text, paragraphs))
                    if not text and cell.tag == CELL:
                        for field in ("string-value", "value", "date-value", "time-value", "boolean-value"):
                            text = cell.get(q("office", field), "")
                            if text:
                                break
                    if text:
                        visible["rowCount"] = row_index + run
                        visible["columnCount"] = max(visible["columnCount"], col + width)
                        if remaining_records > 0 and remaining_text > 0:
                            if len(text) > MAX_CELL_TEXT:
                                text = text[:MAX_CELL_TEXT - 1] + "…"
                                truncated = True
                            remaining_text -= len(text.encode("utf-8"))
                            remaining_records -= 1
                            cells.append([col, width, text])
                        else:
                            truncated = True
                    col += width
                if cells:
                    visible["rows"].append([row_index, run, cells])
                row_index += run
            if stack:
                stack[-1].remove(element)
        elif element.tag == TABLE and len(stack) == table_depth:
            visible = None
            table_depth = None
            stack[-1].remove(element)
    return {"sheets": sheets, "truncated": truncated}


if __name__ == "__main__":
    json.dump(read_workbook(sys.argv[1]), sys.stdout, ensure_ascii=False, separators=(",", ":"))
