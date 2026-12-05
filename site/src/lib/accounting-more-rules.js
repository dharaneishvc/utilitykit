// Debit–credit rules and journal entries for common transactions (accounting-rules-journal-sheet).
// Each section is [topic, rows]; a row is [transaction or rule, debit, credit, note].

const NIL = '—';
const CASH = 'Cash (or Bank)';

const SECTIONS = [
  ['Modern rules', [
    ['Assets (cash, bank, debtors, stock, furniture, land)', 'Increase', 'Decrease', 'Normal balance is a debit. Assets = Liabilities + Capital.'],
    ['Liabilities (creditors, bills payable, loans, outstanding expenses)', 'Decrease', 'Increase', 'Normal balance is a credit.'],
    ['Capital (owner’s equity and reserves)', 'Decrease', 'Increase', 'Normal balance is a credit. Profit increases capital; losses and drawings decrease it.'],
    ['Incomes and gains (sales, commission, interest and rent received)', 'Decrease', 'Increase', 'Normal balance is a credit.'],
    ['Expenses and losses (purchases, wages, rent, salaries, depreciation)', 'Increase', 'Decrease', 'Normal balance is a debit.'],
    ['Drawings (the owner takes cash or goods for personal use)', 'Increase', 'Decrease', 'A debit balance that is deducted from capital at the year end.'],
  ]],
  ['Golden rules', [
    ['Personal account (a person, firm or company: debtors, creditors, capital, loans)', 'Debit the receiver', 'Credit the giver', 'Natural, artificial (firms, companies) and representative personal accounts all follow this rule.'],
    ['Real account (an asset or property: cash, goods, furniture, land)', 'Debit what comes in', 'Credit what goes out', 'Applies to tangible assets and to intangible ones such as goodwill and patents.'],
    ['Nominal account (an expense, loss, income or gain: rent, wages, commission)', 'Debit all expenses and losses', 'Credit all incomes and gains', 'Nominal accounts are closed to the profit and loss account at the year end.'],
  ]],
  ['Normal balances', [
    ['Accounts that normally show a debit balance', 'Assets, expenses and losses, drawings, purchases, sales returns, discount allowed', NIL, 'A credit balance in a bank account is an overdraft and is shown as a liability.'],
    ['Accounts that normally show a credit balance', NIL, 'Liabilities, capital, incomes and gains, sales, purchases returns, discount received, provisions and reserves', 'A debit balance in a creditor’s account (an advance paid) is shown as an asset.'],
    ['Contra accounts (the opposite balance to the account they adjust)', 'Drawings (against capital), sales returns (against sales)', 'Purchases returns (against purchases), provision for doubtful debts (against debtors), provision for depreciation (against the asset)', 'Each is shown as a deduction from the account it adjusts.'],
  ]],
  ['Capital and drawings', [
    ['The proprietor starts the business with cash', CASH, 'Capital', 'Capital is what the business owes its owner.'],
    ['The proprietor brings in an asset (furniture, stock, machinery)', 'The asset account', 'Capital', 'Record the asset at the agreed value.'],
    ['The proprietor withdraws cash for personal use', 'Drawings', CASH, 'Drawings are not a business expense.'],
    ['The proprietor takes goods for personal use', 'Drawings', 'Purchases', 'At cost price. Nothing is sold, so Sales is not credited.'],
    ['A personal expense of the proprietor is paid by the business', 'Drawings', CASH, 'Examples: the proprietor’s life insurance premium or school fees.'],
  ]],
  ['Purchases and sales', [
    ['Goods purchased for cash', 'Purchases', CASH, 'Only goods bought for resale go to Purchases; assets bought for use go to their own account.'],
    ['Goods purchased on credit', 'Purchases', 'Supplier (creditor)', 'No cash moves until the supplier is paid.'],
    ['Goods sold for cash', CASH, 'Sales', 'Record sales at the invoice price after trade discount.'],
    ['Goods sold on credit', 'Customer (debtor)', 'Sales', 'A debtor is an asset.'],
    ['Goods returned to the supplier (purchases return or returns outward)', 'Supplier (creditor)', 'Purchases returns', 'The buyer sends a debit note to the supplier.'],
    ['Goods returned by a customer (sales return or returns inward)', 'Sales returns', 'Customer (debtor)', 'The seller sends a credit note to the customer.'],
    ['Goods distributed as free samples', 'Advertising (or Free samples)', 'Purchases', 'At cost price. It is an expense, not a sale.'],
    ['Goods lost by fire or theft, not insured', 'Loss by fire (or Loss by theft)', 'Purchases', 'At cost price.'],
    ['Goods lost by fire, insurance claim admitted', 'Insurance claim (amount admitted) and Loss by fire (balance)', 'Purchases', 'Only the admitted claim is a receivable; the rest is a loss.'],
  ]],
  ['Discounts', [
    ['Trade discount (allowed or received)', 'No entry', 'No entry', 'A reduction of the list price, not recorded in the books. Book the sale or purchase at the net invoice price.'],
    ['Cash discount allowed to a customer for early payment', `${CASH} and Discount allowed`, 'Customer (debtor)', 'Discount allowed is an expense. The customer’s account is credited with the full amount settled.'],
    ['Cash discount received from a supplier for early payment', 'Supplier (creditor)', `${CASH} and Discount received`, 'Discount received is an income. The supplier’s account is debited with the full amount settled.'],
  ]],
  ['Expenses and incomes', [
    ['Expense paid (rent, wages, salaries, insurance)', 'The expense account', CASH, 'A nominal account, closed to the profit and loss account at the year end.'],
    ['Expense due but not yet paid (outstanding expense)', 'The expense account', 'Outstanding expenses', 'A liability in the balance sheet.'],
    ['Expense paid for the next year (prepaid expense)', 'Prepaid expenses', 'The expense account', 'An asset in the balance sheet.'],
    ['Income received (rent, commission, interest)', CASH, 'The income account', 'Credit the income account with the amount earned in the year.'],
    ['Income earned but not yet received (accrued income)', 'Accrued income', 'The income account', 'An asset in the balance sheet.'],
    ['Income received for the next year (income received in advance)', 'The income account', 'Income received in advance', 'A liability in the balance sheet.'],
  ]],
  ['Depreciation and bad debts', [
    ['Depreciation charged, asset reduced directly', 'Depreciation', 'The asset account', 'The asset is shown at its book value.'],
    ['Depreciation charged, provision for depreciation kept', 'Depreciation', 'Provision for depreciation', 'The asset stays at cost; the provision is deducted from it in the balance sheet.'],
    ['Bad debt written off', 'Bad debts', 'Customer (debtor)', 'Bad debts is an expense.'],
    ['Bad debt recovered (written off in an earlier year)', CASH, 'Bad debts recovered', 'An income. The debtor’s account is not reopened.'],
    ['Provision for doubtful debts created or increased', 'Profit and loss (or Bad debts)', 'Provision for doubtful debts', 'When a provision already exists, only the increase is charged.'],
    ['Provision for doubtful debts reduced', 'Provision for doubtful debts', 'Profit and loss (or Bad debts)', 'The decrease is a gain.'],
    ['Provision for discount on debtors created or increased', 'Profit and loss', 'Provision for discount on debtors', 'Calculated on good debtors, after the provision for doubtful debts.'],
  ]],
  ['Interest', [
    ['Interest on capital allowed to the owner', 'Interest on capital', 'Capital', 'An expense of the business and an income of the owner.'],
    ['Interest on drawings charged to the owner', 'Drawings (or Capital)', 'Interest on drawings', 'An income of the business.'],
  ]],
  ['Loans', [
    ['Loan taken from a bank or lender', CASH, 'Loan from the lender', 'A liability.'],
    ['Interest paid on a loan', 'Interest on loan', CASH, 'An expense.'],
    ['Interest on a loan due but not yet paid', 'Interest on loan', 'Outstanding interest', 'A liability at the year end.'],
    ['Repayment of a loan', 'Loan from the lender', CASH, 'Only the principal; interest is a separate expense.'],
    ['Loan given to another person', 'The borrower (loan receivable)', CASH, 'An asset. Interest received later is an income.'],
  ]],
  ['Fixed assets', [
    ['Asset (furniture, machinery) bought for cash', 'The asset account', CASH, 'Not Purchases, which is only for goods bought for resale.'],
    ['Asset bought on credit', 'The asset account', 'Supplier (creditor)', 'The supplier of the asset is a creditor.'],
    ['Freight and installation paid on a new asset', 'The asset account', CASH, 'Capital expenditure: added to the cost of the asset.'],
    ['Repairs of an existing asset', 'Repairs', CASH, 'Revenue expenditure. An improvement that adds to the asset’s life or capacity is capital expenditure.'],
    ['Asset sold at its book value', CASH, 'The asset account', 'No profit or loss.'],
    ['Asset sold above its book value', CASH, 'The asset account (book value) and Profit on sale of asset', 'Profit on sale is an income.'],
    ['Asset sold below its book value', `${CASH} and Loss on sale of asset`, 'The asset account (book value)', 'Loss on sale is an expense. If a provision for depreciation is kept, debit it and credit the asset at cost.'],
  ]],
  ['Closing entries', [
    ['Opening stock transferred', 'Trading account', 'Opening stock', 'Opening stock is a debit item of the trading account.'],
    ['Purchases transferred', 'Trading account', 'Purchases', 'Transfer the purchases returns as well.'],
    ['Purchases returns transferred', 'Purchases returns', 'Trading account', 'Shown as a deduction from purchases.'],
    ['Direct expenses transferred (wages, carriage inwards)', 'Trading account', 'Each direct expense account', 'Direct expenses are charged in the trading account.'],
    ['Sales transferred', 'Sales', 'Trading account', 'Transfer the sales returns as well.'],
    ['Sales returns transferred', 'Trading account', 'Sales returns', 'Shown as a deduction from sales.'],
    ['Closing stock brought into the books', 'Closing stock', 'Trading account', 'A credit item of the trading account and a current asset in the balance sheet.'],
    ['Gross profit transferred', 'Trading account', 'Profit and loss account', 'For a gross loss, reverse the entry.'],
    ['Indirect expenses and losses transferred (rent, salaries, depreciation, bad debts)', 'Profit and loss account', 'Each expense or loss account', 'Charged in the profit and loss account.'],
    ['Indirect incomes and gains transferred (commission, interest received)', 'Each income or gain account', 'Profit and loss account', 'Credited to the profit and loss account.'],
    ['Net profit transferred to capital', 'Profit and loss account', 'Capital', 'For a net loss, reverse the entry.'],
    ['Drawings transferred to capital', 'Capital', 'Drawings', 'Drawings reduce capital at the year end.'],
  ]],
  ['Partnership', [
    ['Interest on partners’ capital (if the deed allows it)', 'Interest on capital', 'Partners’ capital (or current) accounts', 'Closed to the profit and loss appropriation account.'],
    ['Interest on partners’ drawings', 'Partners’ capital (or current) accounts', 'Interest on drawings', 'An income of the firm, closed to the profit and loss appropriation account.'],
    ['Salary to a partner (if the deed allows it)', 'Partner’s salary', 'Partner’s capital (or current) account', 'Charged to the profit and loss appropriation account.'],
    ['Net profit shared among the partners', 'Profit and loss appropriation', 'Partners’ capital (or current) accounts, in the profit-sharing ratio', 'For a loss, reverse the entry.'],
    ['Premium for goodwill brought in cash by a new partner', CASH, 'Premium for goodwill', 'Then debit Premium for goodwill and credit the old partners’ capital accounts in their sacrificing ratio.'],
    ['Revaluation: an asset is written up', 'The asset account', 'Revaluation', 'The increase is a gain.'],
    ['Revaluation: an asset is written down', 'Revaluation', 'The asset account', 'The decrease is a loss.'],
    ['Revaluation: a liability is increased, or an unrecorded liability is found', 'Revaluation', 'The liability account', 'A loss.'],
    ['Revaluation: a liability is reduced, or an unrecorded asset is found', 'The liability account (or the new asset)', 'Revaluation', 'A gain.'],
    ['Revaluation profit shared by the old partners', 'Revaluation', 'Old partners’ capital accounts, in the old ratio', 'For a loss, reverse the entry.'],
  ]],
  ['Company shares', [
    ['Application money received', 'Bank', 'Share application', 'Includes the money for shares that are not allotted.'],
    ['Application money transferred on allotment', 'Share application', 'Share capital', 'Only for the shares allotted. Refund any excess (Share application Dr, Bank Cr) or adjust it towards allotment.'],
    ['Allotment money due', 'Share allotment', 'Share capital (and Securities premium, for shares issued at a premium)', 'The premium is a capital receipt, shown as securities premium in the balance sheet.'],
    ['Allotment money received', 'Bank', 'Share allotment', 'Credit the amount actually received.'],
    ['Call money due', 'Share first call (or final call)', 'Share capital', 'Called-up capital is the amount asked for so far.'],
    ['Call money received', 'Bank', 'Share first call (or final call)', 'Money not received is shown as calls in arrears.'],
    ['Shares forfeited for non-payment', 'Share capital (amount called up)', 'Share forfeiture (amount received) and Calls in arrears (amount unpaid)', 'The money already paid by the shareholder is retained.'],
    ['Forfeited shares reissued', 'Bank (amount received) and Share forfeiture (discount allowed)', 'Share capital (paid-up value)', 'The discount cannot exceed the forfeiture balance of those shares.'],
    ['Gain on reissue transferred', 'Share forfeiture (balance of the reissued shares)', 'Capital reserve', 'A capital profit.'],
  ]],
];

export const RULE_HEAD = ['Topic', 'Transaction or rule', 'Debit', 'Credit', 'Note'];
export const RULE_ROWS = SECTIONS.flatMap(([topic, rows]) => rows.map((row) => [topic, ...row]));
