"""Parse submitted source text without executing, importing, or building it."""

import importlib
import json
import sys

GRAMMARS = {
    "swift": "tree_sitter_swift",
    "csharp": "tree_sitter_c_sharp",
    "cpp": "tree_sitter_cpp",
}


def parse_tree(parser, source):
    root = parser.parse(source.encode("utf-8")).root_node
    if not root.has_error:
        return None

    nodes = [root]
    while nodes:
        node = nodes.pop()
        if node.is_error or node.is_missing:
            return [node.start_point.row + 1, node.start_point.column + 1]
        nodes.extend(child for child in reversed(node.children) if child.has_error or child.is_missing)

    return [root.start_point.row + 1, root.start_point.column + 1]


def check(inputs):
    parsers = {}
    results = []
    for item in inputs:
        language, source = item["language"], item["source"]
        if language == "python":
            try:
                compile(source, "<generated source>", "exec", dont_inherit=True)
                results.append(None)
            except SyntaxError as error:
                results.append([error.lineno or 1, max(error.offset or 1, 1)])
            continue

        if language not in parsers:
            from tree_sitter import Language, Parser

            grammar = importlib.import_module(GRAMMARS[language])
            parsers[language] = Parser(Language(grammar.language()))
        results.append(parse_tree(parsers[language], source))
    return results


if __name__ == "__main__":
    json.dump(check(json.load(sys.stdin)), sys.stdout)
