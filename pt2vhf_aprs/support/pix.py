"""Pix estático: BR Code (Copia e Cola) e QR Code, gerados localmente.

Segue o Manual de Padrões para Iniciação do Pix (BR Code, EMV MPM): campos TLV e CRC16/CCITT-FALSE
(polinômio 0x1021, valor inicial 0xFFFF) sobre todo o texto, incluindo ``6304``. Valores usam
``Decimal``; não há ponto flutuante. O QR é montado pelo codificador que já vem com o ReportLab,
sem serviço externo. Este módulo não fala com a rede nem registra nada em log.

O app só monta o código: quem confere o beneficiário e confirma o pagamento é o usuário, no
aplicativo do banco. Não há como o app saber se um Pix foi feito.
"""
from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

GUI = "br.gov.bcb.pix"
CENT = Decimal("0.01")
MIN_AMOUNT = Decimal("0.01")
MAX_AMOUNT = Decimal("100000.00")
MAX_PRESETS = 8
CURRENCY = "BRL"
# Faixa aceita para "outro valor" e para os valores sugeridos pela configuração.
CUSTOM_MIN = Decimal("1.00")
CUSTOM_MAX = Decimal("10000.00")

_EVP = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
_PHONE = re.compile(r"\+[1-9][0-9]{9,13}")
_EMAIL = re.compile(r"[a-z0-9._+-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
                    r"(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+")
_TEXT = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9.-]| (?! ))*")
_TXID = re.compile(r"\*\*\*|[A-Za-z0-9]{1,25}")
_TYPED = re.compile(r"[0-9]{1,7}(?:[.,][0-9]{1,2})?")


def crc16(data: bytes) -> int:
    """CRC16/CCITT-FALSE."""
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return crc


def _cpf(digits: str) -> bool:
    if len(set(digits)) == 1:
        return False
    for size in (9, 10):
        check = sum(int(d) * (size + 1 - i) for i, d in enumerate(digits[:size])) * 10 % 11 % 10
        if check != int(digits[size]):
            return False
    return True


def _cnpj(digits: str) -> bool:
    if len(set(digits)) == 1:
        return False
    for size in (12, 13):
        weights = [(size - 7 - i) if i < size - 8 else (size + 1 - i) for i in range(size)]
        rest = sum(int(d) * w for d, w in zip(digits, weights)) % 11
        if (0 if rest < 2 else 11 - rest) != int(digits[size]):
            return False
    return True


def key_type(key) -> str:
    """Tipo da chave Pix: cpf, cnpj, phone, email ou evp. ValueError se não for uma chave válida."""
    if not isinstance(key, str) or not 1 <= len(key) <= 77:
        raise ValueError("Chave Pix inválida")
    if _EVP.fullmatch(key):
        return "evp"
    if _PHONE.fullmatch(key):
        return "phone"
    if key.isascii() and key.isdigit():
        if len(key) == 11 and _cpf(key):
            return "cpf"
        if len(key) == 14 and _cnpj(key):
            return "cnpj"
        raise ValueError("Chave Pix inválida")
    if _EMAIL.fullmatch(key):
        return "email"
    raise ValueError("Chave Pix inválida")


def merchant_text(value, limit: int) -> str:
    """Nome ou cidade do beneficiário: ASCII simples, sem acentos, até ``limit`` caracteres."""
    if not isinstance(value, str) or not 1 <= len(value) <= limit or not _TEXT.fullmatch(value) or value.endswith(" "):
        raise ValueError("Texto do beneficiário inválido")
    return value


def txid(value) -> str:
    if not isinstance(value, str) or not _TXID.fullmatch(value):
        raise ValueError("Identificador da transação inválido")
    return value


def suggested_amount(value) -> Decimal:
    """Valor sugerido da configuração assinada: reais inteiros (10, 25, 50...), sem ponto flutuante."""
    if type(value) is not int or not CUSTOM_MIN <= value <= CUSTOM_MAX:
        raise ValueError("Valor sugerido inválido")
    return Decimal(value).quantize(CENT)


def parse_amount(text, minimum: Decimal = CUSTOM_MIN, maximum: Decimal = CUSTOM_MAX) -> Decimal:
    """Valor digitado pelo usuário ("25", "25,5" ou "25.50"), dentro da faixa permitida."""
    if not isinstance(text, str) or not _TYPED.fullmatch(text):
        raise ValueError("Valor inválido.")
    try:
        value = Decimal(text.replace(",", ".")).quantize(CENT)
    except InvalidOperation:
        raise ValueError("Valor inválido.") from None
    if not minimum <= value <= maximum:
        raise ValueError("Valor fora da faixa permitida.")
    return value


def format_amount(value: Decimal) -> str:
    return str(value.quantize(CENT))


def _tlv(tag: str, value: str) -> str:
    if not value.isascii() or not 1 <= len(value) <= 99:
        raise ValueError("Campo do BR Code fora do tamanho permitido")
    return "%s%02d%s" % (tag, len(value), value)


def build_payload(key: str, merchant_name: str, merchant_city: str, amount: Decimal | None = None,
                  transaction_id: str = "***") -> str:
    """Texto do Pix Copia e Cola (BR Code estático). ``amount`` None deixa o valor em aberto."""
    key_type(key)
    parts = [
        _tlv("00", "01"),                                   # versão do payload
        _tlv("26", _tlv("00", GUI) + _tlv("01", key)),      # conta: arranjo Pix + chave
        _tlv("52", "0000"),                                 # categoria do recebedor (não informada)
        _tlv("53", "986"),                                  # moeda: real
    ]
    if amount is not None:
        if not isinstance(amount, Decimal) or not MIN_AMOUNT <= amount <= MAX_AMOUNT:
            raise ValueError("Valor inválido.")
        parts.append(_tlv("54", format_amount(amount)))
    parts += [
        _tlv("58", "BR"),
        _tlv("59", merchant_text(merchant_name, 25)),
        _tlv("60", merchant_text(merchant_city, 15)),
        _tlv("62", _tlv("05", txid(transaction_id))),
    ]
    body = "".join(parts) + "6304"
    return body + "%04X" % crc16(body.encode("ascii"))


def qr_rows(payload: str) -> list[str]:
    """Matriz do QR Code: uma string de "0"/"1" por linha (1 = módulo escuro), sem margem."""
    from reportlab.graphics.barcode import qrencoder
    if not isinstance(payload, str) or not payload.isascii() or not 1 <= len(payload) <= 512:
        raise ValueError("Conteúdo inválido para o QR Code")
    code = qrencoder.QRCode(None, qrencoder.QRErrorCorrectLevel.M)
    code.addData(payload)
    code.make()
    size = code.getModuleCount()
    return ["".join("1" if code.isDark(row, col) else "0" for col in range(size)) for row in range(size)]
