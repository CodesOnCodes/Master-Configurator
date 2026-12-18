# The Gen Z ad's beat grid, shared by music.py and edit.py. 140 BPM; sections in beats.
BPM = 140
BEAT = 60 / BPM
SECTIONS = [  # name, first beat, last beat (exclusive), music energy
    ('intro', 0, 8, 'intro'),
    ('cloth', 8, 24, 'drop'),
    ('cut', 24, 32, 'drop'),
    ('buttons', 32, 40, 'drop'),
    ('styling', 40, 48, 'drop'),
    ('turn', 48, 56, 'break'),
    ('trousers', 56, 64, 'drop'),
    ('vest', 64, 72, 'drop'),
    ('mix', 72, 76, 'drop'),
    ('models', 76, 84, 'drop'),
    ('garment', 84, 96, 'half'),
    ('phone', 96, 108, 'drop'),
    ('outro', 108, 124, 'outro'),
]
TOTAL = SECTIONS[-1][2]
