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
