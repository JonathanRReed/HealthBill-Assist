export interface MockConfig {
  eligibility: {
    maxDaysSinceLastDeposit: number;
    maxNsfCount: number;
    maxVariabilityRatio: number;
  };
  
  limits: {
    maxLimit: number;
    depositMultiplier: number;
    variabilityPenalty: number;
  };
  
  fees: {
    feePercentage: number;
    minFee: number;
    maxFee: number;
  };
  
  timing: {
    minLoadingMs: number;
    maxLoadingMs: number;
    etaMinutes: number;
  };
  
  demo: {
    showDebugInfo: boolean;
    enableMetrics: boolean;
    mockDelayEnabled: boolean;
  };
}

export const MOCK_CONFIG: MockConfig = {
  eligibility: {
    maxDaysSinceLastDeposit: 21,
    maxNsfCount: 2,
    maxVariabilityRatio: 0.6,
  },
  
  limits: {
    maxLimit: 500,
    depositMultiplier: 0.5,
    variabilityPenalty: 0.25,
  },
  
  fees: {
    feePercentage: 0.01,
    minFee: 1,
    maxFee: 5,
  },
  
  timing: {
    minLoadingMs: 400,
    maxLoadingMs: 750,
    etaMinutes: 3,
  },
  
  demo: {
    showDebugInfo: process.env.NODE_ENV === 'development',
    enableMetrics: true,
    mockDelayEnabled: true,
  },
};

/**
 * Calculate APR-equivalent for transparency
 * This is for comparison purposes only - FairFlow uses flat fees
 */
export function calculateAprEquivalent(fee: number, amount: number, days: number = 14): number {
  if (amount <= 0) return 0;
  return Math.round((fee / amount) * (365 / days) * 100);
}

export interface OfferCalculation {
  isEligible: boolean;
  limit: number;
  fee: number;
  aprEquivalent: number;
  reasons: string[];
  denialReasons?: string[];
}

export function calculateMockOffer(
  deposits: number[],
  nsfCount: number,
  requestedAmount?: number
): OfferCalculation {
  const config = MOCK_CONFIG;
  
  const reasons: string[] = [];
  const denialReasons: string[] = [];
  
  const hasRecentDeposit = deposits.length > 0; // Simplified for demo
  if (hasRecentDeposit) {
    reasons.push("Steady deposits in last 30 days");
  } else {
    denialReasons.push("No recent deposits found");
  }
  
  if (nsfCount <= config.eligibility.maxNsfCount) {
    reasons.push(`${nsfCount} NSF in 60 days`);
  } else {
    denialReasons.push(`Too many NSF incidents (${nsfCount})`);
  }
  
  const avgDeposit = deposits.reduce((sum, dep) => sum + dep, 0) / deposits.length;
  const variance = deposits.reduce((sum, dep) => sum + Math.pow(dep - avgDeposit, 2), 0) / deposits.length;
  const stdDev = Math.sqrt(variance);
  const variabilityRatio = stdDev / avgDeposit;
  
  if (variabilityRatio <= config.eligibility.maxVariabilityRatio) {
    reasons.push("Consistent income pattern");
  } else {
    reasons.push("Variable income pattern (reduced limit)");
  }
  
  const isEligible = denialReasons.length === 0;
  
  if (!isEligible) {
    return {
      isEligible: false,
      limit: 0,
      fee: 0,
      aprEquivalent: 0,
      reasons: [],
      denialReasons,
    };
  }
  
  const baseLimit = Math.round(avgDeposit * config.limits.depositMultiplier);
  const variabilityAdjustment = variabilityRatio > config.eligibility.maxVariabilityRatio ? 
    config.limits.variabilityPenalty : 1;
  const adjustedLimit = Math.round(baseLimit * variabilityAdjustment);
  const finalLimit = Math.min(adjustedLimit, config.limits.maxLimit);
  
  const amount = requestedAmount || finalLimit;
  const baseFee = amount * config.fees.feePercentage;
  const fee = Math.max(config.fees.minFee, Math.min(baseFee, config.fees.maxFee));
  
  const aprEquivalent = calculateAprEquivalent(fee, amount);
  
  return {
    isEligible: true,
    limit: finalLimit,
    fee: Math.round(fee),
    aprEquivalent,
    reasons,
  };
}

export function calculatePaydayComparison(amount: number, days: number = 14) {
  // Industry average payday loan fee: $15-17 per $100 borrowed
  const paydayFeeRate = 0.15; // 15% fee
  const paydayFee = amount * paydayFeeRate;
  const paydayTotal = amount + paydayFee;
  const paydayApr = calculateAprEquivalent(paydayFee, amount, days);
  
  return {
    amount,
    fee: Math.round(paydayFee),
    total: Math.round(paydayTotal),
    aprEquivalent: paydayApr,
  };
}

export function generatePaymentDates(deposits: number[], numPayments: number = 2): string[] {
  const today = new Date();
  const paymentDates: string[] = [];
  
  // Simple logic: assume biweekly deposits, schedule payments accordingly
  for (let i = 0; i < numPayments; i++) {
    const daysFromNow = 14 * (i + 1); // 2 weeks, 4 weeks, etc.
    const paymentDate = new Date(today.getTime() + daysFromNow * 24 * 60 * 60 * 1000);
    
    // Adjust to next Friday if weekend
    const dayOfWeek = paymentDate.getDay();
    if (dayOfWeek === 6) { // Saturday
      paymentDate.setDate(paymentDate.getDate() + 2);
    } else if (dayOfWeek === 0) { // Sunday
      paymentDate.setDate(paymentDate.getDate() + 5);
    }
    
    paymentDates.push(paymentDate.toISOString().split('T')[0]);
  }
  
  return paymentDates;
}

export function formatPaymentDate(dateStr: string): string {
  const date = new Date(dateStr);
  const today = new Date();
  const diffTime = date.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays <= 7) {
    return `Next ${date.toLocaleDateString('en-US', { weekday: 'long' })}`;
  }
  
  return date.toLocaleDateString('en-US', { 
    weekday: 'short', 
    month: 'short', 
    day: 'numeric' 
  });
}