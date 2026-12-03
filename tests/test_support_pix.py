"""PT2VHF Support: Pix estático (BR Code, CRC16/CCITT-FALSE e QR Code local).

Os dados de beneficiário usados aqui são exemplos públicos ou fictícios. Nenhum teste faz
pagamento nem acessa a rede.
"""
import inspect
import unittest
from decimal import Decimal

from pt2vhf_aprs.support import pix

# Exemplo do Manual de Padrões para Iniciação do Pix (Banco Central), sem valor.
BCB_KEY = "123e4567-e12b-12d1-a456-426655440000"
BCB_PAYLOAD = ("00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000"
               "5204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D")


def fields(payload):
    """Decodifica o TLV de primeiro nível do BR Code."""
    out, i = {}, 0
    while i < len(payload):
        tag, size = payload[i:i + 2], int(payload[i + 2:i + 4])
        out[tag] = payload[i + 4:i + 4 + size]
        i += 4 + size
    assert i == len(payload)
    return out


class Crc(unittest.TestCase):
    def test_reference_vectors(self):
        self.assertEqual(pix.crc16(b"123456789"), 0x29B1)      # vetor clássico do CRC16/CCITT-FALSE
        self.assertEqual(pix.crc16(b""), 0xFFFF)
        self.assertEqual("%04X" % pix.crc16(BCB_PAYLOAD[:-4].encode()), "1D3D")


class Payload(unittest.TestCase):
    def test_matches_central_bank_example(self):
        self.assertEqual(pix.build_payload(BCB_KEY, "Fulano de Tal", "BRASILIA"), BCB_PAYLOAD)

    def test_fields_with_amount(self):
        payload = pix.build_payload(BCB_KEY, "Fulano de Tal", "BRASILIA", Decimal("25.00"))
        got = fields(payload)
        self.assertEqual(got["00"], "01")
        self.assertEqual(fields(got["26"]), {"00": "br.gov.bcb.pix", "01": BCB_KEY})
        self.assertEqual((got["52"], got["53"], got["54"], got["58"]), ("0000", "986", "25.00", "BR"))
        self.assertEqual((got["59"], got["60"]), ("Fulano de Tal", "BRASILIA"))
        self.assertEqual(fields(got["62"]), {"05": "***"})
        self.assertEqual(list(got), ["00", "26", "52", "53", "54", "58", "59", "60", "62", "63"])
        self.assertEqual(got["63"], "%04X" % pix.crc16(payload[:-4].encode()))

    def test_amount_formatting_never_uses_floats(self):
        for amount, text in ((Decimal("10"), "10.00"), (Decimal("0.01"), "0.01"), (Decimal("1234.5"), "1234.50"),
                             (Decimal("100000.00"), "100000.00")):
            self.assertEqual(fields(pix.build_payload(BCB_KEY, "A", "B", amount))["54"], text)
        for bad in (10.0, 10, "10.00", Decimal("0"), Decimal("-1"), Decimal("100000.01")):
            with self.assertRaises(ValueError, msg=repr(bad)):
                pix.build_payload(BCB_KEY, "A", "B", bad)
        self.assertNotIn("float(", inspect.getsource(pix))

    def test_crc_is_always_four_uppercase_hex_digits(self):
        for cents in range(1, 400):
            payload = pix.build_payload(BCB_KEY, "A", "B", Decimal(cents) / 100)
            self.assertRegex(payload[-8:], r"^6304[0-9A-F]{4}$")

    def test_longest_fields_fit(self):
        key = "a" * 64 + "@exemplo.com"                                    # 76 caracteres
        payload = pix.build_payload(key, "N" * 25, "C" * 15, Decimal("99999.99"), "A" * 25)
        got = fields(payload)
        self.assertEqual(fields(got["26"])["01"], key)
        self.assertEqual(fields(got["62"])["05"], "A" * 25)

    def test_rejects_bad_beneficiary_data(self):
        for name, city in (("", "BRASILIA"), ("N" * 26, "BRASILIA"), ("João", "BRASILIA"), ("A", ""),
                           ("A", "C" * 16), ("A  B", "X"), (" A", "X"), ("A ", "X"), ("A\nB", "X"),
                           ("A6304FFFF", "X‮"), (None, "X"), ("A", 5)):
            with self.assertRaises(ValueError, msg=repr((name, city))):
                pix.build_payload(BCB_KEY, name, city)
        for bad_txid in ("", "com espaço", "A" * 26, "**", "abc-1", None):
            with self.assertRaises(ValueError, msg=repr(bad_txid)):
                pix.build_payload(BCB_KEY, "A", "B", None, bad_txid)


class Keys(unittest.TestCase):
    def test_valid_keys(self):
        for key, kind in ((BCB_KEY, "evp"), ("52998224725", "cpf"), ("11222333000181", "cnpj"),
                          ("+5511999999999", "phone"), ("fulano.de-tal+pix@exemplo.com.br", "email")):
            self.assertEqual(pix.key_type(key), kind, key)

    def test_invalid_keys(self):
        for key in ("", "52998224724", "11111111111", "11222333000180", "00000000000000", "5511999999999",
                    "+55119", "+0511999999999", "Fulano@Exemplo.com", "fulano@exemplo", "fulano exemplo.com",
                    "123E4567-E12B-12D1-A456-426655440000", "123e4567e12b12d1a456426655440000", "a" * 78,
                    "x@" + "a" * 80 + ".com", "fulano@exemplo.com\n", "１１２２２３３３０００１８１", None, 52998224725):
            with self.assertRaises(ValueError, msg=repr(key)):
                pix.key_type(key)


class Amounts(unittest.TestCase):
    LOW, HIGH = Decimal("1.00"), Decimal("5000.00")

    def test_typed_amounts(self):
        for text, value in (("10", "10.00"), ("25,5", "25.50"), ("25.50", "25.50"), ("5000", "5000.00"),
                            ("1", "1.00"), ("0010,00", "10.00")):
            self.assertEqual(pix.format_amount(pix.parse_amount(text, self.LOW, self.HIGH)), value)

    def test_rejected_amounts(self):
        for text in ("", " ", "0", "0,99", "5000,01", "-10", "+10", "1e3", "10.001", "1.000,00", "R$ 10", "10 ",
                     "dez", "١٠", "99999999", "0x10", "NaN", "Infinity", None, 10, 10.5, Decimal("10")):
            with self.assertRaises(ValueError, msg=repr(text)):
                pix.parse_amount(text, self.LOW, self.HIGH)

    def test_default_range_for_custom_amounts(self):
        self.assertEqual(pix.parse_amount("1"), Decimal("1.00"))
        self.assertEqual(pix.parse_amount("10000"), Decimal("10000.00"))
        for text in ("0,99", "10000,01"):
            with self.assertRaises(ValueError, msg=text):
                pix.parse_amount(text)

    def test_suggested_amounts_from_configuration(self):
        self.assertEqual(pix.suggested_amount(25), Decimal("25.00"))
        self.assertEqual(pix.format_amount(pix.suggested_amount(100)), "100.00")
        for value in (0, -5, 10001, 25.0, "25", True, None, Decimal("25")):
            with self.assertRaises(ValueError, msg=repr(value)):
                pix.suggested_amount(value)


class QrCode(unittest.TestCase):
    FINDER = ["1111111", "1000001", "1011101", "1011101", "1011101", "1000001", "1111111"]

    def test_matrix_shape_and_finder_patterns(self):
        rows = pix.qr_rows(pix.build_payload(BCB_KEY, "Fulano de Tal", "BRASILIA", Decimal("50.00")))
        size = len(rows)
        self.assertTrue(21 <= size <= 177 and (size - 17) % 4 == 0)
        self.assertTrue(all(len(row) == size and set(row) <= {"0", "1"} for row in rows))
        self.assertEqual([row[:7] for row in rows[:7]], self.FINDER)                # canto superior esquerdo
        self.assertEqual([row[-7:] for row in rows[:7]], self.FINDER)               # superior direito
        self.assertEqual([row[:7] for row in rows[-7:]], self.FINDER)               # inferior esquerdo

    def test_different_payloads_give_different_codes(self):
        first = pix.qr_rows(pix.build_payload(BCB_KEY, "A", "B", Decimal("10.00")))
        second = pix.qr_rows(pix.build_payload(BCB_KEY, "A", "B", Decimal("25.00")))
        self.assertNotEqual(first, second)
        self.assertEqual(first, pix.qr_rows(pix.build_payload(BCB_KEY, "A", "B", Decimal("10.00"))))

    def test_rejects_unexpected_content(self):
        for payload in ("", "ação", "x" * 513, None, b"000201"):
            with self.assertRaises(ValueError, msg=repr(payload)):
                pix.qr_rows(payload)


if __name__ == "__main__":
    unittest.main()
