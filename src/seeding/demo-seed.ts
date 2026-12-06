import { Prisma } from '@prisma/client';
import { hash } from 'bcryptjs';

const budgetAllocations = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    department: 'City of Tshwane Water and Sanitation',
    municipality: 'City of Tshwane',
    municipalityCode: 'TSH',
    ward: '4',
    projectName: 'Ward 4 Water Reticulation',
    allocatedAmount: '12500000.00',
    remainingAmount: '3700000.00',
    fiscalYear: 2026,
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    department: 'Gauteng Department of Health',
    municipality: 'City of Tshwane',
    municipalityCode: 'TSH',
    ward: '12',
    projectName: 'Soshanguve Community Clinic Upgrade',
    allocatedAmount: '18400000.00',
    remainingAmount: '9200000.00',
    fiscalYear: 2026,
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    department: 'City of Tshwane Community Services',
    municipality: 'City of Tshwane',
    municipalityCode: 'TSH',
    ward: '29',
    projectName: 'The Orchards Community Hall Repairs',
    allocatedAmount: '2850000.00',
    remainingAmount: '1100000.00',
    fiscalYear: 2026,
  },
];

const suppliers = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    companyName: 'Kopano Waterworks (Pty) Ltd',
    cipcNumber: '2099/000001/07',
    taxCompliant: true,
    isBlacklisted: false,
    bankAccountHash:
      'b78338f6ed2860d8c6e8f74f67552dd25bd693146787befef2ed2fab13ec08c3',
    submissionIp: '192.0.2.10',
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    companyName: 'Imbizo Health Infrastructure (Pty) Ltd',
    cipcNumber: '2099/000002/07',
    taxCompliant: true,
    isBlacklisted: false,
    bankAccountHash:
      '9cedcf06c40f7a20bb7c8e5b606b32eb68b71bd1cf82f04a61c83bdf86c563dd',
    submissionIp: '198.51.100.11',
  },
  {
    id: '20000000-0000-4000-8000-000000000003',
    companyName: 'Mahlathi Civic Works (Pty) Ltd',
    cipcNumber: '2099/000003/07',
    taxCompliant: false,
    isBlacklisted: true,
    bankAccountHash:
      '770b9dbe4780e55370f2679af61908982088e0f6cd356db4fdcc1a4fb5e3b123',
    submissionIp: '203.0.113.12',
  },
  {
    id: '20000000-0000-4000-8000-000000000004',
    companyName: 'Lerato Community Projects (Pty) Ltd',
    cipcNumber: '2099/000004/07',
    taxCompliant: true,
    isBlacklisted: false,
    bankAccountHash:
      '813e3fbbfa782e40b03f03689fe8038a3cce54c624aaf0b6623d29138362f98e',
    submissionIp: '192.0.2.13',
  },
];

const persalEmployees = [
  {
    id: '30000000-0000-4000-8000-000000000001',
    fullName: 'Lerato Mokoena',
    saIdNumber: '0000000000001',
    department: 'City of Tshwane Water and Sanitation',
    role: 'Procurement Officer',
  },
  {
    id: '30000000-0000-4000-8000-000000000002',
    fullName: 'Sipho Ndlovu',
    saIdNumber: '0000000000002',
    department: 'Gauteng Department of Health',
    role: 'Facilities Manager',
  },
  {
    id: '30000000-0000-4000-8000-000000000003',
    fullName: 'Thandiwe Molefe',
    saIdNumber: '0000000000003',
    department: 'City of Tshwane Community Services',
    role: 'Senior Projects Officer',
  },
];

const supplierDirectors = [
  {
    id: '40000000-0000-4000-8000-000000000001',
    supplierId: '20000000-0000-4000-8000-000000000001',
    fullName: 'Kabelo Dlamini',
    saIdNumber: '0000000000004',
  },
  {
    id: '40000000-0000-4000-8000-000000000002',
    supplierId: '20000000-0000-4000-8000-000000000001',
    fullName: 'Refilwe Nkosi',
    saIdNumber: '0000000000005',
  },
  {
    id: '40000000-0000-4000-8000-000000000003',
    supplierId: '20000000-0000-4000-8000-000000000002',
    fullName: 'Sibusiso Mthembu',
    saIdNumber: '0000000000006',
  },
  {
    id: '40000000-0000-4000-8000-000000000004',
    supplierId: '20000000-0000-4000-8000-000000000002',
    fullName: 'Zanele Khumalo',
    saIdNumber: '0000000000007',
  },
  {
    id: '40000000-0000-4000-8000-000000000005',
    supplierId: '20000000-0000-4000-8000-000000000003',
    fullName: 'Bongani Maseko',
    saIdNumber: '0000000000008',
  },
  {
    id: '40000000-0000-4000-8000-000000000006',
    supplierId: '20000000-0000-4000-8000-000000000004',
    fullName: 'Sipho Ndlovu',
    saIdNumber: '0000000000002',
  },
];

const demoUsers: Prisma.UserUncheckedCreateInput[] = [
  {
    id: '50000000-0000-4000-8000-000000000001',
    email: 'citizen.demo@openledger.local',
    fullName: 'OpenLedger Demo Citizen',
    role: 'CITIZEN',
    isActive: true,
  },
  {
    id: '50000000-0000-4000-8000-000000000002',
    email: 'supplier.demo@openledger.local',
    fullName: 'Imbizo Supplier Representative',
    saIdNumber: 'TEST-SUPPLIER-0001',
    role: 'SUPPLIER',
    municipalityCode: 'TSH',
    cipcNumber: '2099/000002/07',
    isActive: true,
  },
  {
    id: '50000000-0000-4000-8000-000000000003',
    email: 'procurement.demo@openledger.local',
    fullName: 'Tshwane Procurement Officer',
    saIdNumber: 'TEST-PROCUREMENT-0001',
    role: 'PROCUREMENT_OFFICER',
    municipalityCode: 'TSH',
    isActive: true,
  },
  {
    id: '50000000-0000-4000-8000-000000000004',
    email: 'committee.demo@openledger.local',
    fullName: 'Tshwane Bid Adjudication Committee Member',
    saIdNumber: 'TEST-COMMITTEE-0001',
    role: 'BID_ADJUDICATION_COMMITTEE',
    municipalityCode: 'TSH',
    isActive: true,
  },
  {
    id: '50000000-0000-4000-8000-000000000005',
    email: 'cfo.demo@openledger.local',
    fullName: 'Tshwane CFO Approver',
    saIdNumber: 'TEST-CFO-0001',
    role: 'CFO_APPROVER',
    municipalityCode: 'TSH',
    isActive: true,
  },
  {
    id: '50000000-0000-4000-8000-000000000006',
    email: 'auditor.demo@openledger.local',
    fullName: 'AGSA Demo Auditor',
    role: 'AGSA_AUDITOR',
    isActive: true,
  },
];

export async function seedDemoData(
  transaction: Prisma.TransactionClient,
): Promise<void> {
  for (const allocation of budgetAllocations) {
    const { id, ...data } = allocation;
    await transaction.budgetAllocation.upsert({
      where: { id },
      create: allocation,
      update: data,
    });
  }

  for (const employee of persalEmployees) {
    const { id, ...data } = employee;
    await transaction.persalEmployee.upsert({
      where: { id },
      create: employee,
      update: data,
    });
  }

  for (const supplier of suppliers) {
    const { id, ...data } = supplier;
    await transaction.supplier.upsert({
      where: { id },
      create: supplier,
      update: data,
    });
  }

  for (const director of supplierDirectors) {
    const { id, ...data } = director;
    await transaction.supplierDirector.upsert({
      where: { id },
      create: director,
      update: data,
    });
  }

  const demoPassword = process.env.DEMO_SEED_PASSWORD;
  if (demoPassword && demoPassword.length < 12) {
    throw new Error('DEMO_SEED_PASSWORD must contain at least 12 characters.');
  }
  const passwordHash = demoPassword
    ? await hash(demoPassword, 12)
    : undefined;

  for (const user of demoUsers) {
    const { id, ...userData } = user;
    await transaction.user.upsert({
      where: { email: user.email },
      create: {
        id,
        ...userData,
        ...(passwordHash ? { passwordHash } : {}),
      },
      update: {
        ...userData,
        ...(passwordHash ? { passwordHash } : {}),
      },
    });
  }
}
