"""Verificación de pagos con wallet EVM (Tangem vía WalletConnect).

El front firma la transacción y manda el tx_hash; aquí lo validamos.
Variables: TANGEM_VERIFY=1, EVM_RPC_URL, EVM_CHAIN_ID (default Sepolia 11155111).
"""

import os
import re

import requests

_TX_RE = re.compile(r"^0x[0-9a-fA-F]{64}$")


def is_valid_tx_hash(h) -> bool:
    return isinstance(h, str) and bool(_TX_RE.match(h))


def _rpc(url: str, method: str, params: list):
    r = requests.post(
        url,
        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
        timeout=8,
    )
    r.raise_for_status()
    data = r.json()
    if data.get("error"):
        raise RuntimeError(str(data["error"]))
    return data.get("result")


def verify_tx(tx_hash: str, expected_to: str | None = None) -> dict:
    url = os.environ.get("EVM_RPC_URL", "")
    if os.environ.get("TANGEM_VERIFY") != "1" or not url:
        return {"verified": True, "status": "skipped", "detail": "Verificación on-chain desactivada"}
    try:
        receipt = _rpc(url, "eth_getTransactionReceipt", [tx_hash])
        if receipt is None:
            return {"verified": False, "status": "pending", "detail": "Transacción aún sin confirmar"}
        if receipt.get("status") != "0x1":
            return {"verified": False, "status": "failed", "detail": "La transacción fue revertida"}
        if expected_to:
            tx = _rpc(url, "eth_getTransactionByHash", [tx_hash]) or {}
            to = (tx.get("to") or "").lower()
            if to != expected_to.lower():
                return {
                    "verified": False,
                    "status": "failed",
                    "detail": "El destinatario no coincide con la wallet del proveedor",
                }
        return {"verified": True, "status": "confirmed", "detail": "Transacción confirmada"}
    except Exception as exc:  # red, RPC caído, JSON inválido...
        return {"verified": False, "status": "pending", "detail": f"No se pudo verificar: {exc}"}


def payment_request(order: dict, member: dict, provider: dict) -> dict:
    return {
        "chain_id": int(os.environ.get("EVM_CHAIN_ID", "11155111")),
        "to": provider.get("wallet_address"),
        "amount_mxn": float(member["share"]) if member.get("share") is not None else None,
        "amount_wei_hint": None,
        "memo": f"AguaFlow orden {order['id']} miembro {member['id']}",
    }
