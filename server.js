const express = require('express');
const bodyParser = require('body-parser');
const admin = require('firebase-admin');
const serviceAccount = require('./serviceAccount.json');
const { createClient } = require('@supabase/supabase-js');
const cors = require('cors');

// Inicializamos Firebase
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

// Configuración de Supabase
const SUPABASE_URL = 'https://aqrmegeuzfftjzdplovd.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxcm1lZ2V1emZmdGp6ZHBsb3ZkIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1NDg3NjAzMiwiZXhwIjoyMDcwNDUyMDMyfQ.-FzTyG2FqZERwTMOqiATOMpjMZQHrRcGsS5U6mlydyE'; // usa el service_role, nunca el anon
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const app = express();
app.use(cors());
app.use(bodyParser.json());

// Ruta de prueba
app.get('/', (req, res) => {
  res.send('Servidor funcionando 🚀');
});

// Ruta para recibir alertas y enviar notificación
app.post('/alerta', async (req, res) => {
  try {
    const { senderName, locationName, latitude, longitude, fcmTokenEmisor } = req.body;

    console.log('Datos recibidos:', senderName, locationName, latitude, longitude);

    // 1. Guardar la alerta en Supabase
    const { error: insertError } = await supabase
      .from('alerts')
      .insert([{
        sender_name: senderName,
        sender_location: locationName,
        latitude,
        longitude,
        timestamp: new Date().toISOString(),
      }]);

    if (insertError) throw insertError;

    // 2. Traer todos los FCM tokens excepto el emisor
    const { data: tokensData, error } = await supabase
      .from('users')
      .select('fcm_token')
      .not('fcm_token', 'is', null)
      .neq('fcm_token', fcmTokenEmisor);

    if (error) throw error;

    if (!tokensData || tokensData.length === 0) {
      return res.status(200).json({ ok: true, mensaje: 'No hay otros usuarios para notificar' });
    }

    // 3. Enviar notificación a cada token
    const results = [];
    for (const user of tokensData) {
      const message = {
        token: user.fcm_token,
        notification: {
          title: `🚨 Alerta de ${senderName}`,
          body: `${locationName}`,
        },
        data: {
          sender_name: senderName,
          sender_location: locationName,
          latitude: latitude.toString(),
          longitude: longitude.toString(),
        },
        android: {
          priority: 'high',
          notification: {
            sound: 'alerta',
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
          },
        },
      };

      try {
        const response = await admin.messaging().send(message);
        console.log('✅ Notificación enviada a token:', user.fcm_token);
        results.push({ token: user.fcm_token, response });
      } catch (e) {
        console.error('❌ Error enviando a token:', user.fcm_token, e.message);
      }
    }

    res.json({ ok: true, mensaje: 'Notificaciones enviadas', results });

  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

// Ruta para cancelar alerta (opcional)
app.post('/cancelar_alerta', async (req, res) => {
  try {
    const { username, lat, lon } = req.body;

    // Eliminar de Supabase
    const { error } = await supabase
      .from('alerts')
      .delete()
      .match({ sender_name: username, latitude: lat, longitude: lon });

    if (error) throw error;

    console.log(`Alerta cancelada por ${username}`);
    res.json({ ok: true, mensaje: 'Alerta cancelada' });

  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

// Inicia el servidor
app.listen(3000, () => {
  console.log('Servidor corriendo en http://localhost:3000 🚀');
});



