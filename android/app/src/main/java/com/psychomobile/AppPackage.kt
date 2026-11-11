package com.psychomobile

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Modules natifs de cette application : voix du coach, fichier de sauvegarde et widget. */
class AppPackage : BaseReactPackage() {

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    when (name) {
      CoachVoiceModule.NAME -> CoachVoiceModule(reactContext)
      BackupFileModule.NAME -> BackupFileModule(reactContext)
      TodayWidgetModule.NAME -> TodayWidgetModule(reactContext)
      else -> null
    }

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    listOf(CoachVoiceModule.NAME, BackupFileModule.NAME, TodayWidgetModule.NAME).associateWith { name ->
      ReactModuleInfo(
        name = name,
        className = name,
        canOverrideExistingModule = false,
        needsEagerInit = false,
        isCxxModule = false,
        isTurboModule = true,
      )
    }
  }
}
