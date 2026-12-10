# Chat integration tests using a fake Gemini response and backend tool results.

from types import SimpleNamespace

import app.api.v1.chat as chat_module


class FakePart:
    def __init__(self, function_call=None):
        self.function_call = function_call

    @classmethod
    def from_function_response(cls, name, response):
        return cls()


class FakeContent:
    def __init__(self, role, parts):
        self.role = role
        self.parts = parts


class FakeCandidate:
    def __init__(self, content):
        self.content = content


class FakeTypes:
    Content = FakeContent
    Part = FakePart

    @staticmethod
    def GenerateContentConfig(**kwargs):
        return kwargs


class FakeModels:
    def __init__(self):
        self.calls = 0

    def generate_content(self, **kwargs):
        self.calls += 1
        if self.calls == 1:
            call = SimpleNamespace(
                name="calculate_aggregation",
                args={"column": "revenue", "operation": "sum"},
            )
            content = FakeContent("model", [FakePart(function_call=call)])
            return SimpleNamespace(candidates=[FakeCandidate(content)], text=None)
        return SimpleNamespace(candidates=[], text="Verified total revenue is 14400.")


def test_chat_uses_backend_tool_result(client, auth_headers, monkeypatch):
    with open("sample_data/sales.csv", "rb") as sample:
        upload = client.post(
            "/api/v1/datasets/upload",
            headers=auth_headers,
            files={"file": ("sales.csv", sample, "text/csv")},
        )
    dataset_id = upload.json()["id"]

    models = FakeModels()
    fake_client = SimpleNamespace(models=models)
    monkeypatch.setattr(chat_module, "is_gemini_configured", lambda: True)
    monkeypatch.setattr(
        chat_module,
        "generate_with_tools",
        lambda prompt, history: (fake_client, object(), FakeTypes, []),
    )

    response = client.post(
        f"/api/v1/chat/{dataset_id}",
        headers=auth_headers,
        json={"question": "What is total revenue?"},
    )
    assert response.status_code == 200
    assert response.json()["result"]["value"] == 14400
    assert response.json()["answer"] == "Verified total revenue is 14400."
    assert models.calls == 2
