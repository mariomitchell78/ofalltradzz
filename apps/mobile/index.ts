// Order matters: 'expo' installs the loader that lib/screen-loader wraps, before any screen loads.
import 'expo';
import './src/lib/screen-loader';
import 'expo-router/entry';
