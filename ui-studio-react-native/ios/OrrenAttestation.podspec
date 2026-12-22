require "json"

package = JSON.parse(File.read(File.join(__dir__, "..", "package.json")))

Pod::Spec.new do |s|
  s.name           = "OrrenAttestation"
  s.version        = package["version"]
  s.summary        = package["description"]
  s.homepage       = "https://orren.so"
  s.license        = { :type => package["license"] }
  s.authors        = "Orren"
  s.platforms      = { :ios => "14.0" }
  s.source         = { :git => "https://github.com/westinlet/orren-ui-studio.git", :tag => "v#{s.version}" }
  s.source_files   = "*.{h,m,mm,swift}"
  s.swift_version  = "5.7"
  s.frameworks     = "DeviceCheck", "CryptoKit", "Security"
  s.dependency     "React-Core"
end
