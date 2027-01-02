import Foundation
import DeviceCheck
import CryptoKit
import Security
import React

@objc(OrrenAttestation)
class OrrenAttestation: NSObject {

  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc(isSupported:rejecter:)
  func isSupported(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    if #available(iOS 14.0, *) {
      resolve(DCAppAttestService.shared.isSupported)
    } else {
      resolve(false)
    }
  }

  @objc(iosGenerateKey:rejecter:)
  func iosGenerateKey(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard #available(iOS 14.0, *) else {
      reject("UNSUPPORTED", "Apple App Attest requires iOS 14.0 or later.", nil)
      return
    }
    let service = DCAppAttestService.shared
    guard service.isSupported else {
      reject("UNSUPPORTED", "Apple App Attest is not supported on this device (simulators are unsupported).", nil)
      return
    }
    service.generateKey { keyId, error in
      if let error = error {
        reject("KEY_GEN_FAILED", error.localizedDescription, error)
        return
      }
      guard let keyId = keyId else {
        reject("KEY_GEN_FAILED", "Failed to generate App Attest key.", nil)
        return
      }
      resolve(keyId)
    }
  }

  @objc(iosAttestKey:challenge:resolver:rejecter:)
  func iosAttestKey(
    _ keyId: String,
    challenge: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard #available(iOS 14.0, *) else {
      reject("UNSUPPORTED", "Apple App Attest requires iOS 14.0 or later.", nil)
      return
    }
    let service = DCAppAttestService.shared
    guard service.isSupported else {
      reject("UNSUPPORTED", "Apple App Attest is not supported on this device.", nil)
      return
    }
    guard let challengeData = challenge.data(using: .utf8) else {
      reject("INVALID_INPUT", "Invalid UTF-8 challenge string.", nil)
      return
    }
    let clientDataHash = Data(SHA256.hash(data: challengeData))
    service.attestKey(keyId, clientDataHash: clientDataHash) { attestationObject, error in
      if let error = error {
        reject("ATTEST_FAILED", error.localizedDescription, error)
        return
      }
      guard let attestationObject = attestationObject else {
        reject("ATTEST_FAILED", "Apple App Attest returned an empty attestation object.", nil)
        return
      }
      resolve(attestationObject.base64EncodedString())
    }
  }

  @objc(iosGenerateAssertion:clientDataUtf8:resolver:rejecter:)
  func iosGenerateAssertion(
    _ keyId: String,
    clientDataUtf8: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard #available(iOS 14.0, *) else {
      reject("UNSUPPORTED", "Apple App Attest requires iOS 14.0 or later.", nil)
      return
    }
    let service = DCAppAttestService.shared
    guard service.isSupported else {
      reject("UNSUPPORTED", "Apple App Attest is not supported on this device.", nil)
      return
    }
    guard let payloadData = clientDataUtf8.data(using: .utf8) else {
      reject("INVALID_INPUT", "Invalid UTF-8 client data.", nil)
      return
    }
    let clientDataHash = Data(SHA256.hash(data: payloadData))
    service.generateAssertion(keyId, clientDataHash: clientDataHash) { assertionObject, error in
      if let error = error {
        reject("ASSERTION_FAILED", error.localizedDescription, error)
        return
      }
      guard let assertionObject = assertionObject else {
        reject("ASSERTION_FAILED", "Apple App Attest returned an empty assertion.", nil)
        return
      }
      resolve(assertionObject.base64EncodedString())
    }
  }

  @objc(randomBytesBase64Url:resolver:rejecter:)
  func randomBytesBase64Url(
    _ byteCount: NSNumber,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let count = max(1, min(byteCount.intValue, 256))
    var bytes = [UInt8](repeating: 0, count: count)
    let status = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
    guard status == errSecSuccess else {
      reject("RNG_FAILED", "SecRandomCopyBytes failed with status \(status).", nil)
      return
    }
    let b64 = Data(bytes).base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
    resolve(b64)
  }
}
