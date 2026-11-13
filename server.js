const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 5000;

const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

console.log('⚡ SUPABASE CONNECTION CENTER INITIALIZED');

// Only someone with the ADMIN_KEY can add or delete products.
// Set ADMIN_KEY in your .env (local) and in the Render dashboard (live).
const ADMIN_KEY = process.env.ADMIN_KEY;

if (!ADMIN_KEY) {
  console.warn('⚠️  ADMIN_KEY is not set. Adding/deleting products is disabled until you set it.');
}

function requireAdmin(req, res, next) {
  if (!ADMIN_KEY) {
    return res.status(503).json({ error: 'ADMIN_KEY is not set on the server yet.' });
  }

  const provided = Buffer.from(req.get('x-admin-key') || '');
  const expected = Buffer.from(ADMIN_KEY);
  const valid = provided.length === expected.length && crypto.timingSafeEqual(provided, expected);

  if (!valid) {
    return res.status(401).json({ error: 'Invalid admin key.' });
  }
  next();
}

app.get('/', (req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/admin/verify', requireAdmin, (req, res) => {
  res.json({ ok: true });
});

app.get('/api/products', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('jersey-backend')
      .select('*');

    if (error) throw error;

    const mappedData = (data || []).map(item => ({
      ...item,
      isLongSleeve: item.isLongsleeve !== undefined ? item.isLongsleeve : item.isLongSleeve
    }));

    res.json(mappedData);
  } catch (err) {
    console.error('Fetch error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/products', requireAdmin, upload.single('imageFile'), async (req, res) => {
  console.log('--- Incoming Request Body ---', req.body);
  
  try {
    const { name, price, category, isLongSleeve, discount, era, notablePlayers } = req.body;
    let publicImageUrl = '';

    if (req.file) {
      const fileName = `${Date.now()}-${req.file.originalname}`;
      
      const { data: storageData, error: storageError } = await supabase.storage
        .from('jersey-artwork')
        .upload(fileName, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: true
        });

      if (storageError) throw storageError;

      const { data: publicUrlData } = supabase.storage
        .from('jersey-artwork')
        .getPublicUrl(fileName);

      publicImageUrl = publicUrlData.publicUrl;
    } else {
      publicImageUrl = req.body.image || '/jersey1.png';
    }

    const dbPayload = {
      name: name || 'Unnamed Jersey',
      price: Number(price) || 0,
      category: category || 'Club Kits',
      image: publicImageUrl,
      isLongsleeve: isLongSleeve === 'true' || isLongSleeve === true,
      discount: discount !== undefined && discount !== null && discount !== '' ? Number(discount) : 0,
      era: era || 'Modern',
      notablePlayers: notablePlayers || 'Club Legends'
    };

    const { data, error } = await supabase
      .from('jersey-backend')
      .insert([dbPayload])
      .select();

    if (error) {
      console.error('Supabase Insertion Error:', error);
      throw error;
    }

    const clientResponse = {
      id: data[0].id,
      name: data[0].name,
      price: data[0].price,
      category: data[0].category,
      image: data[0].image,
      isLongSleeve: data[0].isLongsleeve,
      discount: data[0].discount,
      era: data[0].era,
      notablePlayers: data[0].notablePlayers
    };

    res.status(201).json(clientResponse);
  } catch (err) {
    console.error('Insertion crash logged:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/products/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { data, error } = await supabase
      .from('jersey-backend')
      .delete()
      .eq('id', id)
      .select();

    if (error) throw error;
    
    if (!data || data.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json({ message: 'Product deleted successfully', deletedProduct: data[0] });
  } catch (err) {
    console.error('Deletion error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 LIVE BACKEND CENTER RUNNING ON PORT ${PORT}`);
});