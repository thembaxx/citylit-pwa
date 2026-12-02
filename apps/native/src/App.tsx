import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import {
  useNavigation,
  createStackNavigator,
  NavigationContainer,
  type StackNavigationProp,
} from 'nitro-ui-navigation';
import {
  Image,
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  TextInput,
  useColorScheme,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer';
import { LANDMARKS, LANDMARK_TAGS } from '../../../src/data/landmarks';
import { filterLandmarks, parseSearch } from '../../../src/lib/landmarkSearch';
import type { LandmarkMeta, LandmarkTag } from '../../../src/types/citylit';
import citylitIcon from './assets/citylit-icon.png';

type Routes = {
  Explore: undefined;
  Landmark: { index: number };
};
type NativeNavigation = StackNavigationProp<Routes>;
type TagFilter = LandmarkTag | 'All';

const Stack = createStackNavigator<Routes>();
const DARK = {
  background: '#101216',
  surface: '#1b1e24',
  raised: '#252932',
  text: '#f4f2ec',
  muted: '#a4a8b0',
  accent: '#d3a56b',
  border: '#333740',
};
const LIGHT = {
  background: '#f5f3ed',
  surface: '#ffffff',
  raised: '#ece9e0',
  text: '#252923',
  muted: '#70756d',
  accent: '#80552e',
  border: '#e0ddd4',
};

function matchingLandmarks(query: string, tag: TagFilter): number[] {
  const parsed = parseSearch(query);
  return filterLandmarks(LANDMARKS, {
    province: 'All',
    tag,
    favorites: new Set(),
    tokens: parsed.tokens,
  }).map(({ i }) => i);
}

function Pressable({
  children,
  onPress,
  background,
  borderColor,
  layout,
}: {
  children: ReactNode;
  onPress: () => void;
  background?: string;
  borderColor?: string;
  layout?: ComponentProps<typeof View>['layout'];
}) {
  const tap = useMemo(() => {
    const recognizer = new TapGestureRecognizer();
    recognizer.onTap = onPress;
    return recognizer;
  }, [onPress]);

  return (
    <View
      layout={layout}
      style={{
        background,
        borderColor,
        cornerRadius: 14,
      }}
      gestureRecognizers={[tap]}
    >
      {children}
    </View>
  );
}

function TagPill({
  label,
  selected,
  palette,
  onPress,
}: {
  label: string;
  selected: boolean;
  palette: typeof DARK;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      background={selected ? palette.accent : palette.surface}
      borderColor={selected ? palette.accent : palette.border}
      layout={{ paddingHorizontal: 13, paddingVertical: 9 }}
    >
      <Text
        color={selected ? palette.background : palette.text}
        fontSize={13}
        fontWeight="semibold"
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ExploreScreen() {
  const isDark = useColorScheme() === 'dark';
  const palette = isDark ? DARK : LIGHT;
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeNavigation>();
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<TagFilter>('All');
  const results = matchingLandmarks(query, selectedTag);

  return (
    <View layout={{ flex: 1, paddingTop: insets.top }} style={{ background: palette.background }}>
      <View
        layout={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingHorizontal: 22,
          paddingTop: 18,
          paddingBottom: 14,
        }}
      >
        <Image image={citylitIcon} resizeMode="contain" layout={{ width: 54, height: 54 }} />
        <View layout={{ flex: 1, gap: 6 }}>
          <Text color={palette.accent} fontSize={12} fontWeight="bold">
            CITYLIT · SOUTH AFRICA
          </Text>
          <Text color={palette.text} fontSize={30} fontWeight="bold">
            Places worth knowing.
          </Text>
          <Text color={palette.muted} fontSize={14}>
            Explore the stories behind South Africa’s landmarks.
          </Text>
        </View>
      </View>

      <View
        layout={{
          marginHorizontal: 20,
          marginBottom: 14,
          paddingHorizontal: 14,
          paddingVertical: 3,
        }}
        style={{
          background: isDark ? '#f0eee8' : '#ffffff',
          cornerRadius: 14,
          borderColor: palette.border,
        }}
      >
        <TextInput
          placeholder="Search places, provinces, or interests"
          onTextChanged={({ text }) => setQuery(text)}
          layout={{ height: 48 }}
        />
      </View>

      <View
        layout={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          marginHorizontal: 20,
          marginBottom: 14,
        }}
      >
        <TagPill
          label="All places"
          selected={selectedTag === 'All'}
          palette={palette}
          onPress={() => setSelectedTag('All')}
        />
        {LANDMARK_TAGS.map((tag) => (
          <TagPill
            key={tag}
            label={tag}
            selected={selectedTag === tag}
            palette={palette}
            onPress={() => setSelectedTag(tag)}
          />
        ))}
      </View>

      <View layout={{ paddingHorizontal: 22, paddingBottom: 10 }}>
        <Text color={palette.muted} fontSize={12} fontWeight="semibold">
          {`${results.length} ${results.length === 1 ? 'PLACE' : 'PLACES'}`}
        </Text>
      </View>

      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent
          layout={{ gap: 11, paddingHorizontal: 18, paddingBottom: insets.bottom + 24 }}
        >
          {results.map((index) => {
            const landmark = LANDMARKS[index];
            return (
              <LandmarkRow
                key={landmark.k}
                landmark={landmark}
                palette={palette}
                onPress={() => navigation.navigate('Landmark', { index })}
              />
            );
          })}
          {results.length === 0 && (
            <View layout={{ paddingVertical: 36, alignItems: 'center', gap: 8 }}>
              <Text color={palette.text} fontSize={18} fontWeight="semibold">
                No places found
              </Text>
              <Text color={palette.muted} fontSize={14}>
                Try another name, province, or interest.
              </Text>
            </View>
          )}
        </ScrollViewContent>
      </ScrollView>
    </View>
  );
}

function LandmarkRow({
  landmark,
  palette,
  onPress,
}: {
  landmark: LandmarkMeta;
  palette: typeof DARK;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      background={palette.surface}
      borderColor={palette.border}
      layout={{ padding: 16, gap: 8 }}
    >
      <Text color={palette.text} fontSize={18} fontWeight="semibold">
        {landmark.k}
      </Text>
      <Text color={palette.muted} fontSize={13}>
        {landmark.c}
      </Text>
      <Text color={palette.muted} fontSize={14} numberOfLines={2} ellipsizeMode="tail">
        {landmark.f}
      </Text>
      <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 3 }}>
        {landmark.tags.slice(0, 3).map((tag) => (
          <View
            key={tag}
            layout={{ paddingHorizontal: 9, paddingVertical: 5 }}
            style={{ background: palette.raised, cornerRadius: 10 }}
          >
            <Text color={palette.accent} fontSize={11} fontWeight="medium">
              {tag}
            </Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

function LandmarkScreen({ route }: { route: { params: Routes['Landmark'] } }) {
  const isDark = useColorScheme() === 'dark';
  const palette = isDark ? DARK : LIGHT;
  const insets = useSafeAreaInsets();
  const landmark = LANDMARKS[route.params.index];

  if (!landmark) {
    return (
      <View
        layout={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
        style={{ background: palette.background }}
      >
        <Text color={palette.text}>Place not found.</Text>
      </View>
    );
  }

  return (
    <View layout={{ flex: 1, paddingTop: insets.top }} style={{ background: palette.background }}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent
          layout={{
            gap: 18,
            paddingHorizontal: 22,
            paddingTop: 26,
            paddingBottom: insets.bottom + 32,
          }}
        >
          <Text color={palette.accent} fontSize={12} fontWeight="bold">
            FIELD GUIDE · {landmark.biome.toUpperCase()}
          </Text>
          <Text color={palette.text} fontSize={32} fontWeight="bold">
            {landmark.k}
          </Text>
          <Text color={palette.muted} fontSize={16}>
            {landmark.c}
          </Text>
          <View
            layout={{ padding: 18, gap: 10 }}
            style={{ background: palette.surface, cornerRadius: 18, borderColor: palette.border }}
          >
            <Text color={palette.accent} fontSize={12} fontWeight="bold">
              THE STORY
            </Text>
            <Text color={palette.text} fontSize={16} lineHeight={24}>
              {landmark.f}
            </Text>
          </View>
          <View layout={{ gap: 8 }}>
            <Text color={palette.text} fontSize={18} fontWeight="semibold">
              Look closer
            </Text>
            {landmark.dots.map((dot, index) => (
              <View
                key={`${landmark.k}-${index}`}
                layout={{ flexDirection: 'row', gap: 10, paddingVertical: 8 }}
              >
                <Text
                  color={palette.accent}
                  fontSize={14}
                  fontWeight="bold"
                >{`0${index + 1}`}</Text>
                <Text color={palette.muted} fontSize={14} lineHeight={21}>
                  {dot[3]}
                </Text>
              </View>
            ))}
          </View>
          <View
            layout={{ padding: 16, gap: 6 }}
            style={{ background: palette.raised, cornerRadius: 16 }}
          >
            <Text color={palette.text} fontSize={14} fontWeight="semibold">
              Location
            </Text>
            <Text color={palette.muted} fontSize={14}>
              {Math.abs(landmark.coords[0]).toFixed(2)}° S · {landmark.coords[1].toFixed(2)}° E
            </Text>
          </View>
          <Text color={palette.muted} fontSize={12}>
            The interactive 3D diorama, live weather, and offline PWA features remain available in
            the web app.
          </Text>
        </ScrollViewContent>
      </ScrollView>
    </View>
  );
}

export function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen
          name="Explore"
          component={ExploreScreen}
          options={{ title: 'Citylit', headerShown: false }}
        />
        <Stack.Screen
          name="Landmark"
          component={LandmarkScreen}
          options={({ route }) => ({ title: LANDMARKS[route.params.index]?.k ?? 'Place' })}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
