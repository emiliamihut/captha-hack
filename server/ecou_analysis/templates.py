"""Ideal, unit-size shapes for reference and synthetic test fixtures."""
import numpy as np
from .preprocessing import resample_xy


def ideal_shape(shape, n=128):
    """Closed reference in screen coordinates (positive y points down).

    Starts at the bottom of circle/heart or top of star; equal arc spacing.
    These references are not pass/fail criteria for humans.
    """
    t = np.linspace(0, 2 * np.pi, 2049)
    if shape == "circle":
        xy = np.column_stack((np.sin(t), np.cos(t)))
    elif shape == "heart":
        t = t + np.pi
        x = 16 * np.sin(t) ** 3
        y = -(13*np.cos(t) - 5*np.cos(2*t) - 2*np.cos(3*t) - np.cos(4*t))
        xy = np.column_stack((x, y))
    elif shape == "star":
        # Pentagram: the five points joined by crossing lines, as people draw it
        # in one stroke.
        angles = -np.pi / 2 + np.arange(5) * 4 * np.pi / 5
        vertices = np.column_stack((np.cos(angles), np.sin(angles)))
        xy = np.vstack((vertices, vertices[0]))
    else:
        raise ValueError(f"Unsupported template: {shape}")
    xy[-1] = xy[0]
    result = resample_xy(xy, n)
    # Center at the starting point; use one scale for both axes.
    return (result - result[0]) / np.linalg.norm(np.ptp(xy, axis=0))
