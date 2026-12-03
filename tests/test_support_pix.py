"""PT2VHF Support: validação da chave Pix e dos dados do beneficiário vindos da configuração assinada.

Desde a referência v0.7.1 a tela mostra só a chave Pix (com "Copiar chave Pix"): o app não gera
Pix Copia e Cola nem QR Code. Os dados de beneficiário usados aqui são exemplos públicos ou
fictícios. Nenhum teste faz pagamento nem acessa a rede.
"""
import unittest
from decimal import Decimal

from pt2vhf_aprs.support import pix

# Chave aleatória (EVP) do exemplo do Manual de Padrões para Iniciação do Pix (Banco Central).
BCB_KEY = "123e4567-e12b-12d1-a456-426655440000"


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


class Merchant(unittest.TestCase):
    def test_valid_beneficiary_text(self):
        self.assertEqual(pix.merchant_text("Fulano de Tal", 25), "Fulano de Tal")
        self.assertEqual(pix.merchant_text("BRASILIA", 15), "BRASILIA")

    def test_rejects_bad_beneficiary_text(self):
        for value, limit in (("", 25), ("a" * 26, 25), ("São Paulo", 15), ("Fulano  de Tal", 25),
                             ("Fulano ", 25), (" Fulano", 25), ("Fulano\nTal", 25), (None, 25), (5, 25)):
            with self.assertRaises(ValueError, msg=repr(value)):
                pix.merchant_text(value, limit)


class Amounts(unittest.TestCase):
    # suggested_amounts continua validado no esquema, mas a tela não usa valores.
    def test_suggested_amounts_from_configuration(self):
        self.assertEqual(pix.suggested_amount(25), Decimal("25.00"))
        self.assertEqual(pix.format_amount(pix.suggested_amount(100)), "100.00")
        for value in (0, -5, 10001, 25.0, "25", True, None, Decimal("25")):
            with self.assertRaises(ValueError, msg=repr(value)):
                pix.suggested_amount(value)


class NoPaymentCodeGenerator(unittest.TestCase):
    def test_payload_and_qr_generator_is_not_ported(self):
        for name in ("build_payload", "qr_rows", "crc16", "parse_amount", "txid"):
            self.assertFalse(hasattr(pix, name), name)


if __name__ == "__main__":
    unittest.main()
