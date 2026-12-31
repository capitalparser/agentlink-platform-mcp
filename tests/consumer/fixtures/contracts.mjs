// Public contracts of every domain, read from the built registrations.
import { registerTaxDomainTools } from '../../../dist/domains/tax/tools.js';
import { registerRndDomainTools } from '../../../dist/domains/rnd/tools.js';
import { registerSubsidyDomainTools } from '../../../dist/domains/subsidy/tools.js';
import { registerLaborHrDomainTools } from '../../../dist/domains/labor-hr/tools.js';
import { registerPfvDomainTools } from '../../../dist/domains/pfv/tools.js';
import { registerFundsDomainTools } from '../../../dist/domains/funds/tools.js';
import { registerAccountingDomainTools } from '../../../dist/domains/accounting/tools.js';
import { registerDisclosureDomainTools } from '../../../dist/domains/disclosure/tools.js';
import { registerLawDomainTools } from '../../../dist/domains/law/tools.js';
import { registerDealDomainTools } from '../../../dist/domains/deal/tools.js';
import { registerNonprofitDomainTools } from '../../../dist/domains/nonprofit/tools.js';
import { registerFinanceDomainTools } from '../../../dist/domains/finance/tools.js';
import { registerTradeDomainTools } from '../../../dist/domains/trade/tools.js';

const REGISTER = {
  tax: registerTaxDomainTools, rnd: registerRndDomainTools, subsidy: registerSubsidyDomainTools,
  labor_hr: registerLaborHrDomainTools, pfv: registerPfvDomainTools, funds: registerFundsDomainTools,
  accounting: registerAccountingDomainTools, disclosure: registerDisclosureDomainTools, law: registerLawDomainTools,
  deal: registerDealDomainTools, nonprofit: registerNonprofitDomainTools, finance: registerFinanceDomainTools, trade: registerTradeDomainTools,
};
export const DOMAINS = Object.keys(REGISTER);

export function domainContracts(domain, McpServer) {
  return REGISTER[domain](new McpServer({ name: 'contract-source', version: '0' }), { setStatusListener() {} });
}
