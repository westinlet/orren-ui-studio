declare module "react-native" {
  import type * as React from "react";

  export type StyleProp<T> = T | null | undefined | false | StyleProp<T>[];

  export interface ViewStyle {
    [key: string]: unknown;
  }

  export interface TextStyle extends ViewStyle {
    color?: string;
    fontSize?: number;
    fontWeight?:
      | "normal"
      | "bold"
      | "100"
      | "200"
      | "300"
      | "400"
      | "500"
      | "600"
      | "700"
      | "800"
      | "900";
    fontFamily?: string;
    fontStyle?: "normal" | "italic";
    lineHeight?: number;
    textAlign?: "auto" | "left" | "right" | "center" | "justify";
    textDecorationLine?:
      | "none"
      | "underline"
      | "line-through"
      | "underline line-through";
    letterSpacing?: number;
  }

  export interface ImageStyle extends ViewStyle {
    resizeMode?: "cover" | "contain" | "stretch" | "repeat" | "center";
    tintColor?: string;
  }

  export interface LayoutRectangle {
    x: number;
    y: number;
    width: number;
    height: number;
  }

  export interface NativeSyntheticEvent<T> {
    nativeEvent: T;
  }

  export interface NativeScrollEvent {
    contentOffset: { x: number; y: number };
    contentSize: { width: number; height: number };
    layoutMeasurement: { width: number; height: number };
  }

  export const View: React.ComponentType<{
    style?: StyleProp<ViewStyle>;
    children?: React.ReactNode;
    accessible?: boolean;
    accessibilityLabel?: string;
    accessibilityRole?: string;
    testID?: string;
    pointerEvents?: "box-none" | "none" | "box-only" | "auto";
  }>;

  export const SafeAreaView: React.ComponentType<{
    style?: StyleProp<ViewStyle>;
    children?: React.ReactNode;
  }>;

  export const Text: React.ComponentType<{
    style?: StyleProp<TextStyle>;
    children?: React.ReactNode;
    numberOfLines?: number;
    ellipsizeMode?: "head" | "middle" | "tail" | "clip";
    selectable?: boolean;
    onPress?: () => void;
    accessibilityLabel?: string;
  }>;

  export const Pressable: React.ComponentType<{
    style?:
      | StyleProp<ViewStyle>
      | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
    children?:
      | React.ReactNode
      | ((state: { pressed: boolean }) => React.ReactNode);
    onPress?: () => void;
    onLongPress?: () => void;
    disabled?: boolean;
    accessibilityRole?: string;
    accessibilityLabel?: string;
    accessibilityState?: Record<string, unknown>;
    hitSlop?: number | { top?: number; bottom?: number; left?: number; right?: number };
    testID?: string;
  }>;

  export const TouchableOpacity: React.ComponentType<{
    style?: StyleProp<ViewStyle>;
    children?: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    activeOpacity?: number;
    accessibilityRole?: string;
    accessibilityLabel?: string;
  }>;

  export const TextInput: React.ComponentType<{
    style?: StyleProp<TextStyle>;
    value?: string;
    defaultValue?: string;
    placeholder?: string;
    placeholderTextColor?: string;
    multiline?: boolean;
    editable?: boolean;
    autoCapitalize?: "none" | "sentences" | "words" | "characters";
    autoCorrect?: boolean;
    returnKeyType?: string;
    blurOnSubmit?: boolean;
    onChangeText?: (text: string) => void;
    onSubmitEditing?: () => void;
    accessibilityLabel?: string;
    testID?: string;
  }>;

  export const ScrollView: React.ComponentType<{
    style?: StyleProp<ViewStyle>;
    contentContainerStyle?: StyleProp<ViewStyle>;
    horizontal?: boolean;
    showsHorizontalScrollIndicator?: boolean;
    showsVerticalScrollIndicator?: boolean;
    keyboardShouldPersistTaps?: "always" | "never" | "handled";
    onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    scrollEventThrottle?: number;
    children?: React.ReactNode;
  }>;

  export interface FlatListRef<T = unknown> {
    scrollToEnd: (params?: { animated?: boolean }) => void;
    scrollToOffset: (params: { offset: number; animated?: boolean }) => void;
    scrollToIndex: (params: { index: number; animated?: boolean }) => void;
  }

  export const FlatList: <T>(props: {
    ref?: React.Ref<FlatListRef<T>>;
    data: readonly T[] | null | undefined;
    renderItem: (info: { item: T; index: number }) => React.ReactElement | null;
    keyExtractor?: (item: T, index: number) => string;
    style?: StyleProp<ViewStyle>;
    contentContainerStyle?: StyleProp<ViewStyle>;
    ListHeaderComponent?: React.ReactElement | React.ComponentType | null;
    ListFooterComponent?: React.ReactElement | React.ComponentType | null;
    ListEmptyComponent?: React.ReactElement | React.ComponentType | null;
    keyboardShouldPersistTaps?: "always" | "never" | "handled";
    onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    scrollEventThrottle?: number;
    onContentSizeChange?: (w: number, h: number) => void;
    inverted?: boolean;
    horizontal?: boolean;
    scrollEnabled?: boolean;
    showsVerticalScrollIndicator?: boolean;
    showsHorizontalScrollIndicator?: boolean;
  }) => React.ReactElement | null;

  export const Image: React.ComponentType<{
    source: { uri: string; headers?: Record<string, string> } | number;
    style?: StyleProp<ImageStyle>;
    resizeMode?: "cover" | "contain" | "stretch" | "repeat" | "center";
    accessibilityLabel?: string;
    onError?: () => void;
  }>;

  export const Modal: React.ComponentType<{
    visible?: boolean;
    transparent?: boolean;
    animationType?: "none" | "slide" | "fade";
    presentationStyle?:
      | "fullScreen"
      | "pageSheet"
      | "formSheet"
      | "overFullScreen";
    onRequestClose?: () => void;
    children?: React.ReactNode;
  }>;

  export const ActivityIndicator: React.ComponentType<{
    size?: "small" | "large" | number;
    color?: string;
    style?: StyleProp<ViewStyle>;
  }>;

  export const KeyboardAvoidingView: React.ComponentType<{
    style?: StyleProp<ViewStyle>;
    behavior?: "height" | "position" | "padding";
    keyboardVerticalOffset?: number;
    children?: React.ReactNode;
  }>;

  export const Platform: {
    OS: "ios" | "android" | "windows" | "macos" | "web";
    Version: string | number;
    select: <T>(specifics: {
      ios?: T;
      android?: T;
      default?: T;
    }) => T | undefined;
  };

  export const Linking: {
    openURL: (url: string) => Promise<void>;
    canOpenURL: (url: string) => Promise<boolean>;
  };

  export const NativeModules: Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>>;

  export const StyleSheet: {
    create: <T extends Record<string, ViewStyle | TextStyle | ImageStyle>>(styles: T) => T;
    hairlineWidth: number;
    absoluteFillObject: ViewStyle;
  };

  export const Easing: {
    cubic: (t: number) => number;
    out: (easing: (t: number) => number) => (t: number) => number;
  };

  export namespace Animated {
    class Value {
      constructor(value: number);
      setValue(value: number): void;
    }
    interface CompositeAnimation {
      start(callback?: (result: { finished: boolean }) => void): void;
      stop(): void;
    }
    const View: React.ComponentType<{
      style?: StyleProp<ViewStyle>;
      children?: React.ReactNode;
    }>;
    function timing(
      value: Value,
      config: {
        toValue: number;
        duration?: number;
        easing?: (t: number) => number;
        useNativeDriver: boolean;
      }
    ): CompositeAnimation;
    function parallel(animations: CompositeAnimation[]): CompositeAnimation;
  }

  export function useColorScheme(): "light" | "dark" | null | undefined;
  export function useWindowDimensions(): {
    width: number;
    height: number;
    scale: number;
    fontScale: number;
  };
}

declare module "expo-modules-core" {
  export function requireOptionalNativeModule<T = Record<string, unknown>>(name: string): T | null;
}
