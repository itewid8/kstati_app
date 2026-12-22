import { createDensityStyles } from '@/ui/density';
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, Icon, useTheme } from '@/ui';

export function LinkCards({ urls, poster, onRemove }: { urls?: string[]; poster?: string; onRemove?: (url: string) => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  const [failed, setFailed] = useState('');
  const [broken, setBroken] = useState('');
  return urls?.length ? (
    <View style={styles.stack}>
      {urls.map((url) => {
        const parsed = new URL(url);
        const host = parsed.hostname.replace(/^www\./, '');
        const film = host === 'kinopoisk.ru' && parsed.pathname.startsWith('/film/');
        const search = host === 'kinopoisk.ru' && parsed.searchParams.has('kp_query');
        return (
          <View key={url} style={styles.item}>
          <Pressable accessibilityRole="link" accessibilityLabel={`Открыть ${url}`}
            onPress={() => { setFailed(''); void Linking.openURL(url).catch(() => setFailed(url)); }}
            style={({ pressed }) => [styles.row, { backgroundColor: c.alt, opacity: pressed ? 0.65 : 1 }]}>
            {poster && poster !== broken ? <Image source={{ uri: poster }} style={styles.poster} onError={() => setBroken(poster)} /> : null}
            <View style={styles.info}>
              <Text numberOfLines={1} style={[styles.host, { color: c.text }]}>{film || search ? 'Кинопоиск' : host}</Text>
              <Text numberOfLines={1} style={[styles.path, { color: failed === url ? c.red : c.muted }]}>
                {failed === url ? 'Не удалось открыть' : film ? 'Открыть карточку' : search ? 'Найти по названию' : parsed.pathname + parsed.search}
              </Text>
            </View>
            <Icon name="link" size={18} color={c.accent} />
          </Pressable>
          {onRemove ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Убрать ссылку ${host}`} onPress={() => onRemove(url)} style={styles.remove}>
              <Icon name="close" size={18} color={c.muted} />
            </Pressable>
          ) : null}
          </View>
        );
      })}
    </View>
  ) : null;
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  stack: { gap: px(5), marginTop: px(6) },
  item: { flexDirection: 'row', alignItems: 'center' },
  remove: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flex: 1, minWidth: 0, borderRadius: 8, paddingHorizontal: px(10), paddingVertical: px(6), minHeight: hit(46), flexDirection: 'row', alignItems: 'center', gap: px(8) },
  poster: { width: hit(40), height: hit(56), borderRadius: 5 },
  info: { flex: 1, minWidth: 0 },
  host: { fontFamily: fonts.sans600, fontSize: 13 },
  path: { fontFamily: fonts.sans400, fontSize: 12 },
}));
