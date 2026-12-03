"""PT2VHF Support: contribuições voluntárias (Pix, Buy Me a Coffee, GitHub Sponsors).

O aplicativo continua 100% gratuito: quem contribui e quem não contribui têm exatamente as
mesmas funções. Este pacote só mostra os meios de contribuição que vierem de uma configuração
assinada e validada; ele não coleta dados, não acompanha pagamentos e não confirma nada.

Módulos, pensados para serem reaproveitados em outros aplicativos PT2VHF:

* ``trust``    âncoras de confiança e limites fixos no app;
* ``crypto``   verificação da assinatura Ed25519;
* ``schema``   JSON estrito e validação da configuração;
* ``urls``     lista de destinos permitidos;
* ``pix``      BR Code, CRC16 e QR Code locais;
* ``client``   download HTTPS;
* ``store``    cache e estado contra retrocesso;
* ``service``  orquestração e falha segura.

Portado do PT2VHF Mesh Analyzer v0.7.0 (mesmo contrato, mesma chave, mesma configuração).
Documentação em docs/support/.
"""
from .errors import SecurityError, SupportError, TransportError
from .service import MESSAGE_UNAVAILABLE, SupportService

__all__ = ["MESSAGE_UNAVAILABLE", "SecurityError", "SupportError", "SupportService", "TransportError"]
