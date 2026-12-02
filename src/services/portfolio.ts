import type { PortfolioResponse } from '../types/portfolio'

export async function fetchPortfolio(): Promise<PortfolioResponse | null> {
  try {
    const response = await fetch('/api/portfolio')
    if (!response.ok) return null
    return await response.json() as PortfolioResponse
  } catch {
    return null
  }
}
