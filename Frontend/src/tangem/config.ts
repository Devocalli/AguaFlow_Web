export const WALLETCONNECT_PROJECT_ID: string = (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? '').trim()

export const EVM_CHAIN_ID: number = Number(import.meta.env.VITE_EVM_CHAIN_ID ?? 11155111) || 11155111

// Tipo de cambio de DEMO (no es de mercado): wei por 1 MXN.
// Con 1e12 wei/MXN, $475 MXN = 0.000475 ETH de prueba (red de prueba).
export const WEI_PER_MXN: bigint = (() => {
  try {
    return BigInt(import.meta.env.VITE_TANGEM_WEI_PER_MXN || '1000000000000')
  } catch {
    return 1000000000000n
  }
})()

export const TANGEM_ENABLED: boolean = WALLETCONNECT_PROJECT_ID.length > 0
