def validate_token(token: str, strict: bool = False) -> bool:
    if strict:
        return len(token) > 10
    return len(token) > 0


def transform_data(items: list, limit: int = 100) -> list:
    return [item.upper() for item in items[:limit]]


def _internal_helper(x: int) -> int:
    return x * 3
