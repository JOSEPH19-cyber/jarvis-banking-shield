"""Vérifie un véritable appel d’outil auprès du fournisseur LLM configuré, sans déclencher d’intervention."""

import json

from .agent import Arguments, ChatCompletions, ToolCall


def main():
    """Teste la disponibilité du fournisseur et valide la structure de sa réponse."""

    try:
        provider = ChatCompletions()
        reply = provider.next([{"role": "user", "content": "Appelez l’outil campaign une fois, sans argument. Ceci est un test de disponibilité."}],
                              forced_tool="campaign")
        calls = [ToolCall.model_validate(item) for item in reply.get("tool_calls") or []]
        if len(calls) != 1 or calls[0].function.name != "campaign":
            raise ValueError("Appel campaign absent")
        Arguments.model_validate_json(calls[0].function.arguments)
    except Exception as error:
        print(json.dumps({"available": False, "structured_tool_call": False, "error_type": type(error).__name__}))
        return 1
    print(json.dumps({"available": True, "structured_tool_call": True, "mode": "llm"}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
