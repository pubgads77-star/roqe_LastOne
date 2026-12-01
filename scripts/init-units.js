import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, writeBatch } from 'firebase-admin/firestore';
import fs from 'fs';

const SERVICE_ACCOUNT = JSON.parse(fs.readFileSync('serviceAccountKey.json', 'utf8'));

if (!getApps().length) {
  initializeApp({ credential: cert(SERVICE_ACCOUNT) });
}
const db = getFirestore();

async function initializeUnits() {
  console.log('🔧 Initializing units in Firestore...');
  
  const units = [
    {
      id: 'apt-01-unit-01',
      apartmentId: 'apt-01',
      name: 'رُقِيّ 1',
      unitNumber: 1,
      isActive: true,
      bookingComUnitId: 'roqi-apartments-apt-01-unit-01',
      createdAt: new Date().toISOString()
    },
    {
      id: 'apt-01-unit-02',
      apartmentId: 'apt-01',
      name: 'رُقِيّ 2',
      unitNumber: 2,
      isActive: true,
      bookingComUnitId: 'roqi-apartments-apt-01-unit-02',
      createdAt: new Date().toISOString()
    }
  ];
  
  const batch = writeBatch(db);
  
  for (const unit of units) {
    const unitRef = db.collection('units').doc(unit.id);
    const existing = await unitRef.get();
    
    if (!existing.exists) {
      batch.set(unitRef, unit);
      console.log(`➕ Adding unit: ${unit.id} (${unit.name})`);
    } else {
      console.log(`✅ Unit already exists: ${unit.id}`);
    }
  }
  
  await batch.commit();
  console.log('✅ Units initialization complete!');
}

initializeUnits()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Initialization failed:', err);
    process.exit(1);
  });