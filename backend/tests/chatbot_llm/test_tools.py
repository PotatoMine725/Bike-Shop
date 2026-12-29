from app.modules.chatbot.llm.gemini import to_gemini_schema


def test_to_gemini_schema_strips_unsupported_keys_recursively():
    schema = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "filters": {
                "type": "object",
                "additionalProperties": False,
                "properties": {"brand": {"type": "string", "default": "x"}},
            },
            "ids": {"type": "array", "items": {"type": "integer", "additionalProperties": False}},
        },
    }
    assert to_gemini_schema(schema) == {
        "type": "object",
        "properties": {
            "filters": {"type": "object", "properties": {"brand": {"type": "string"}}},
            "ids": {"type": "array", "items": {"type": "integer"}},
        },
    }


def test_to_gemini_schema_does_not_mutate_input():
    schema = {"type": "object", "additionalProperties": False, "properties": {}}
    to_gemini_schema(schema)
    assert "additionalProperties" in schema


def test_to_gemini_schema_keeps_property_names_that_look_like_keywords():
    schema = {
        "type": "object",
        "properties": {
            "title": {"type": "string", "title": "Title"},
            "default": {"type": "string"},
        },
        "required": ["title"],
    }
    assert to_gemini_schema(schema) == {
        "type": "object",
        "properties": {"title": {"type": "string"}, "default": {"type": "string"}},
        "required": ["title"],
    }


def test_to_gemini_schema_inlines_local_refs():
    schema = {
        "type": "object",
        "properties": {
            "filter": {"$ref": "#/$defs/Filter"},
            "tags": {"type": "array", "items": {"$ref": "#/$defs/Tag"}},
        },
        "$defs": {
            "Filter": {"type": "object", "properties": {"tag": {"$ref": "#/$defs/Tag"}}},
            "Tag": {"type": "string", "title": "Tag"},
        },
    }
    assert to_gemini_schema(schema) == {
        "type": "object",
        "properties": {
            "filter": {"type": "object", "properties": {"tag": {"type": "string"}}},
            "tags": {"type": "array", "items": {"type": "string"}},
        },
    }


def test_to_gemini_schema_rejects_recursive_refs():
    import pytest

    from app.modules.chatbot.llm.base import LLMError

    schema = {
        "type": "object",
        "properties": {"child": {"$ref": "#/$defs/Node"}},
        "$defs": {"Node": {"type": "object", "properties": {"child": {"$ref": "#/$defs/Node"}}}},
    }
    with pytest.raises(LLMError, match="recursive"):
        to_gemini_schema(schema)
