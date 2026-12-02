import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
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
import { MMKV } from 'nitro-mmkv';
import { LANDMARKS, LANDMARK_TAGS } from '../../../src/data/landmarks';
import { filterLandmarks, parseSearch } from '../../../src/lib/landmarkSearch';
import type { LandmarkMeta, LandmarkTag } from '../../../src/types/citylit';
import {
  parseNativePersonalState,
  serializeNativePersonalState,
  type NativePersonalState,
} from './personalState';
import citylitIcon from './assets/citylit-icon.png';

type Routes = {
  Explore: undefined;
  Landmark: { index: number };
};
type NativeNavigation = StackNavigationProp<Routes>;
type TagFilter = LandmarkTag | 'All';
type PersonalFilter = 'All' | 'Saved' | 'Visited';
type PersonalContextValue = {
  state: NativePersonalState;
  update: (updater: (state: NativePersonalState) => NativePersonalState) => void;
};

const Stack = createStackNavigator<Routes>();
const PERSONAL_STATE_KEY = 'personal-state-v1';
const personalStorage = new MMKV({ id: 'citylit.personal' });
const PersonalContext = createContext<PersonalContextValue | null>(null);

function usePersonalState(): PersonalContextValue {
  const context = useContext(PersonalContext);
  if (!context) throw new Error('Personal state is unavailable outside the app provider.');
  return context;
}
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

function matchingLandmarks(
  query: string,
  tag: TagFilter,
  personalFilter: PersonalFilter,
  personal: NativePersonalState
): number[] {
  const parsed = parseSearch(query);
  const savedIndices = new Set(
    LANDMARKS.flatMap((landmark, index) => (personal.saved.has(landmark.k) ? [index] : []))
  );
  return filterLandmarks(LANDMARKS, {
    province: personalFilter === 'Saved' ? 'Saved' : 'All',
    tag,
    favorites: savedIndices,
    tokens: parsed.tokens,
  })
    .filter(({ lm }) => personalFilter !== 'Visited' || personal.visited.has(lm.k))
    .map(({ i }) => i);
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
  const { state: personal } = usePersonalState();
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<TagFilter>('All');
  const [personalFilter, setPersonalFilter] = useState<PersonalFilter>('All');
  const results = matchingLandmarks(query, selectedTag, personalFilter, personal);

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
          marginBottom: 10,
        }}
      >
        {(['All', 'Saved', 'Visited'] as const).map((filter) => (
          <TagPill
            key={filter}
            label={
              filter === 'All'
                ? 'All places'
                : filter === 'Saved'
                  ? `Saved · ${personal.saved.size}`
                  : `Visited · ${personal.visited.size}`
            }
            selected={personalFilter === filter}
            palette={palette}
            onPress={() => setPersonalFilter(filter)}
          />
        ))}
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
          label="All interests"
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
                saved={personal.saved.has(landmark.k)}
                visited={personal.visited.has(landmark.k)}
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
  saved,
  visited,
  onPress,
}: {
  landmark: LandmarkMeta;
  palette: typeof DARK;
  saved: boolean;
  visited: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      background={palette.surface}
      borderColor={palette.border}
      layout={{ padding: 16, gap: 8 }}
    >
      <View layout={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text color={palette.text} fontSize={18} fontWeight="semibold">
          {landmark.k}
        </Text>
        <Text color={palette.accent} fontSize={12} fontWeight="semibold">
          {saved ? 'SAVED' : visited ? 'VISITED' : ''}
        </Text>
      </View>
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
  const { state: personal, update } = usePersonalState();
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
          <View layout={{ flexDirection: 'row', gap: 10 }}>
            <TagPill
              label={personal.saved.has(landmark.k) ? '★ Saved' : '☆ Save place'}
              selected={personal.saved.has(landmark.k)}
              palette={palette}
              onPress={() =>
                update((current) => {
                  const saved = new Set(current.saved);
                  if (saved.has(landmark.k)) saved.delete(landmark.k);
                  else saved.add(landmark.k);
                  return { ...current, saved };
                })
              }
            />
            <TagPill
              label={personal.visited.has(landmark.k) ? '✓ Visited' : 'Mark visited'}
              selected={personal.visited.has(landmark.k)}
              palette={palette}
              onPress={() =>
                update((current) => {
                  const visited = new Set(current.visited);
                  if (visited.has(landmark.k)) visited.delete(landmark.k);
                  else visited.add(landmark.k);
                  return { ...current, visited };
                })
              }
            />
          </View>
          <View
            layout={{ padding: 16, gap: 10 }}
            style={{ background: palette.surface, cornerRadius: 16, borderColor: palette.border }}
          >
            <Text color={palette.text} fontSize={16} fontWeight="semibold">
              Your field note
            </Text>
            <TextInput
              key={landmark.k}
              multiline
              defaultValue={personal.notes[landmark.k] ?? ''}
              placeholder="Add a memory or a note for this place"
              onTextChanged={({ text }) =>
                update((current) => ({
                  ...current,
                  notes: { ...current.notes, [landmark.k]: text },
                }))
              }
              layout={{ height: 120, padding: 10 }}
              style={{ background: palette.raised, cornerRadius: 12 }}
            />
            <Text color={palette.muted} fontSize={12}>
              Notes stay on this device and are available offline.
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
  const [state, setState] = useState(() =>
    parseNativePersonalState(personalStorage.getString(PERSONAL_STATE_KEY))
  );
  const stateRef = useRef(state);
  const update = useMemo(
    () => (updater: (current: NativePersonalState) => NativePersonalState) => {
      const next = updater(stateRef.current);
      stateRef.current = next;
      personalStorage.set(PERSONAL_STATE_KEY, serializeNativePersonalState(next));
      setState(next);
    },
    []
  );
  const context = useMemo<PersonalContextValue>(() => ({ state, update }), [state, update]);

  return (
    <PersonalContext.Provider value={context}>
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
    </PersonalContext.Provider>
  );
}
