package so.orren.uistudio

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.IntegrityTokenRequest
import java.math.BigInteger
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec

class OrrenAttestationModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "OrrenAttestation"

  private fun base64Url(bytes: ByteArray): String =
    Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

  private fun fixed32Bytes(value: BigInteger): ByteArray {
    val raw = value.toByteArray()
    return when {
      raw.size == 32 -> raw
      raw.size > 32 -> raw.copyOfRange(raw.size - 32, raw.size)
      else -> ByteArray(32 - raw.size) + raw
    }
  }

  private fun derToIeeeP1363(der: ByteArray): ByteArray {
    if (der.size < 8 || der[0] != 0x30.toByte()) {
      throw IllegalArgumentException("Invalid ASN.1 DER ECDSA signature")
    }
    var offset = 2
    if ((der[1].toInt() and 0x80) != 0) {
      val lenBytes = der[1].toInt() and 0x7f
      offset = 2 + lenBytes
    }
    if (der[offset] != 0x02.toByte()) throw IllegalArgumentException("Missing r integer tag")
    val rLen = der[offset + 1].toInt() and 0xff
    val rBytes = der.copyOfRange(offset + 2, offset + 2 + rLen)
    offset += 2 + rLen
    if (der[offset] != 0x02.toByte()) throw IllegalArgumentException("Missing s integer tag")
    val sLen = der[offset + 1].toInt() and 0xff
    val sBytes = der.copyOfRange(offset + 2, offset + 2 + sLen)

    val out = ByteArray(64)
    val rFixed = fixed32Bytes(BigInteger(1, rBytes))
    val sFixed = fixed32Bytes(BigInteger(1, sBytes))
    System.arraycopy(rFixed, 0, out, 0, 32)
    System.arraycopy(sFixed, 0, out, 32, 32)
    return out
  }

  @ReactMethod
  fun isSupported(promise: Promise) {
    promise.resolve(Build.VERSION.SDK_INT >= Build.VERSION_CODES.N)
  }

  @ReactMethod
  fun randomBytesBase64Url(byteCount: Int, promise: Promise) {
    try {
      val count = byteCount.coerceIn(1, 256)
      val bytes = ByteArray(count)
      SecureRandom().nextBytes(bytes)
      promise.resolve(base64Url(bytes))
    } catch (e: Exception) {
      promise.reject("RNG_FAILED", e.message, e)
    }
  }

  @ReactMethod
  fun androidEnsureKey(alias: String, promise: Promise) {
    try {
      val keyStore = KeyStore.getInstance("AndroidKeyStore")
      keyStore.load(null)

      if (!keyStore.containsAlias(alias)) {
        val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
        val builder = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
          .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
          .setDigests(KeyProperties.DIGEST_SHA256)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          try {
            builder.setIsStrongBoxBacked(true)
            kpg.initialize(builder.build())
            kpg.generateKeyPair()
          } catch (_: Exception) {
            val fallback = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
              .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
              .setDigests(KeyProperties.DIGEST_SHA256)
              .build()
            kpg.initialize(fallback)
            kpg.generateKeyPair()
          }
        } else {
          kpg.initialize(builder.build())
          kpg.generateKeyPair()
        }
      }

      val cert = keyStore.getCertificate(alias)
        ?: throw IllegalStateException("Keystore certificate missing for alias $alias")
      val pubKey = cert.publicKey as ECPublicKey
      val x = base64Url(fixed32Bytes(pubKey.w.affineX))
      val y = base64Url(fixed32Bytes(pubKey.w.affineY))

      val canonicalJwk = "{\"crv\":\"P-256\",\"kty\":\"EC\",\"x\":\"$x\",\"y\":\"$y\"}"
      val jkt = base64Url(MessageDigest.getInstance("SHA-256").digest(canonicalJwk.toByteArray(Charsets.UTF_8)))

      val jwkMap = Arguments.createMap().apply {
        putString("kty", "EC")
        putString("crv", "P-256")
        putString("x", x)
        putString("y", y)
      }
      val result = Arguments.createMap().apply {
        putString("keyId", jkt)
        putString("jkt", jkt)
        putMap("publicKeyJwk", jwkMap)
      }
      promise.resolve(result)
    } catch (e: Exception) {
      promise.reject("ANDROID_KEY_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun androidRequestPlayIntegrityToken(nonce: String, cloudProjectNumber: String?, promise: Promise) {
    try {
      val manager = IntegrityManagerFactory.create(reactContext)
      val builder = IntegrityTokenRequest.builder().setNonce(nonce)
      if (!cloudProjectNumber.isNullOrBlank()) {
        builder.setCloudProjectNumber(cloudProjectNumber.trim().toLong())
      }
      manager.requestIntegrityToken(builder.build())
        .addOnSuccessListener { response ->
          promise.resolve(response.token())
        }
        .addOnFailureListener { err ->
          promise.reject("PLAY_INTEGRITY_ERROR", err.message, err)
        }
    } catch (e: Exception) {
      promise.reject("PLAY_INTEGRITY_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun androidSignEs256(alias: String, dataUtf8: String, promise: Promise) {
    try {
      val keyStore = KeyStore.getInstance("AndroidKeyStore")
      keyStore.load(null)
      val entry = keyStore.getEntry(alias, null) as? KeyStore.PrivateKeyEntry
        ?: throw IllegalStateException("AndroidKeyStore private key missing for alias $alias")
      val sig = Signature.getInstance("SHA256withECDSA")
      sig.initSign(entry.privateKey)
      sig.update(dataUtf8.toByteArray(Charsets.UTF_8))
      val der = sig.sign()
      val raw = derToIeeeP1363(der)
      promise.resolve(base64Url(raw))
    } catch (e: Exception) {
      promise.reject("ANDROID_SIGN_ERROR", e.message, e)
    }
  }
}
